// Credits are a ledger. Rows are only added, the balance is their sum, and every row has a key that can exist once.
//
//   grant   +10  when an account is made
//   hold     -N  when a video starts
//   charge    0  when it is finished: the hold becomes final
//   return   +N  when it fails or is cancelled
import type { Tx } from "./db";
import { db } from "./db";
import { env } from "./env";

export class NotEnoughCredits extends Error {
  constructor(
    readonly need: number,
    readonly have: number,
  ) {
    super(`This needs ${need} credit${need === 1 ? "" : "s"} and you have ${have}.`);
    this.name = "NotEnoughCredits";
  }
}

/** 1 credit for each started minute of upload. */
export const creditsFor = (seconds: number) => Math.max(1, Math.ceil(Math.round(seconds * 10) / 600 - 1e-9));
/** The first changes are free, then each costs one. `done` is how many changes this video has had. */
export const changeCost = (done: number) => (done < env.freeChanges ? 0 : 1);

export const balance = async (userId: string, tx: Tx | typeof db = db) =>
  (await tx.creditEntry.aggregate({ where: { userId }, _sum: { amount: true } }))._sum.amount ?? 0;

export const grantSignup = (userId: string) =>
  add(db, { userId, kind: "grant", amount: env.signupCredits, note: "Welcome credits", key: `grant:signup:${userId}` });

async function add(
  tx: Tx | typeof db,
  e: { userId: string; kind: string; amount: number; note: string; key: string; renderId?: string },
) {
  try {
    await tx.creditEntry.create({ data: e });
    return true;
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") return false;
    throw err;
  } // it already happened
}

/** Take the credits for a render before it starts. Call it in the transaction that creates the render. */
export async function hold(tx: Tx, userId: string, renderId: string, amount: number, note: string) {
  if (amount <= 0) return;
  const have = await balance(userId, tx);
  if (have < amount) throw new NotEnoughCredits(amount, have);
  await tx.creditEntry.create({
    data: { userId, kind: "hold", amount: -amount, note, renderId, key: `hold:${renderId}` },
  });
  // SQLite lets one writer in at a time, so this second look sees every hold there is.
  if ((await balance(userId, tx)) < 0) throw new NotEnoughCredits(amount, have);
}

/** A hold ends exactly one way: charged or returned. `settle:` can exist once, so a late retry cannot do both. */
async function settle(renderId: string, how: "charge" | "return", note: string) {
  const held = await db.creditEntry.findUnique({ where: { key: `hold:${renderId}` } });
  if (!held) return false;
  return add(db, {
    userId: held.userId,
    kind: how,
    amount: how === "return" ? -held.amount : 0,
    note,
    renderId,
    key: `settle:${renderId}`,
  });
}
export const charge = (renderId: string) => settle(renderId, "charge", "Video finished");
export const giveBack = (renderId: string, why = "Video failed, credits returned") => settle(renderId, "return", why);
