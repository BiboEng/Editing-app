import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { grantSignup } from "./credits";
import { db } from "./db";
import { env } from "./env";
import { storage } from "./storage";

export const auth = betterAuth({
  appName: "Reels",
  baseURL: env.appUrl,
  secret:
    env.authSecret ||
    (process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build"
      ? undefined
      : "local-development-only-secret-please-change"),
  database: prismaAdapter(db, { provider: "sqlite" }),
  emailAndPassword: { enabled: true, minPasswordLength: 8, maxPasswordLength: 128, autoSignIn: true },
  session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24, cookieCache: { enabled: true, maxAge: 120 } },
  rateLimit: {
    enabled: process.env.AUTH_RATE_LIMIT !== "off",
    storage: "database",
    window: 60,
    max: 60,
    customRules: { "/sign-in/email": { window: 60, max: 8 }, "/sign-up/email": { window: 3600, max: 12 } },
  },
  user: {
    deleteUser: {
      enabled: true,
      beforeDelete: async (u) => {
        // The rows go with the account. The files have to be removed by hand.
        const [files, renders] = await Promise.all([
          db.asset.findMany({ where: { userId: u.id } }),
          db.render.findMany({ where: { version: { video: { project: { userId: u.id } } } } }),
        ]);
        for (const k of [
          ...files.flatMap((f) => [f.key, f.playKey, f.posterKey, f.stripKey, f.analysisKey]),
          ...renders.flatMap((r) => [r.key, r.posterKey]),
        ])
          if (k) await storage.remove(k).catch(() => {});
      },
    },
  },
  databaseHooks: {
    user: {
      create: {
        after: async (u) => {
          await grantSignup(u.id);
        },
      },
    },
  },
  advanced: { useSecureCookies: env.appUrl.startsWith("https://") },
  plugins: [nextCookies()],
});
