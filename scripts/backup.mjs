// A copy of everything people made:  npm run backup            (into backups/)
//                                    npm run backup -- D:\Reels (into another folder or drive)
//
// Holds the database and all files, not the downloaded models. Safe while the site is running: SQLite makes the copy
// itself, so it is never half written. The five newest copies are kept.
import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const KEEP = 5,
  NAME = /^reels-\d{4}-\d{2}-\d{2}-\d{6}$/;
process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
if (existsSync(".env")) process.loadEnvFile(".env");
const data = resolve(process.env.DATA_DIR || "./data"),
  from = resolve((process.env.DATABASE_URL || "file:./data/app.db").replace(/^file:/, "")),
  root = resolve(process.argv[2] || "backups"),
  now = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString(),
  name = `reels-${now.slice(0, 10)}-${now.slice(11, 19).replaceAll(":", "")}`,
  part = join(root, `${name}.part`);
if (!existsSync(from)) {
  console.error(`There is no database at ${from} yet, so there is nothing to back up.`);
  process.exit(1);
}
mkdirSync(part, { recursive: true });
const db = new Database(from, { readonly: true });
await db.backup(join(part, "app.db"));
db.close();
const files = join(data, "files");
if (existsSync(files)) cpSync(files, join(part, "files"), { recursive: true, filter: (f) => !f.endsWith(".part") });

// The copy has to open and be whole before it counts as a backup.
const copy = new Database(join(part, "app.db"), { readonly: true }),
  ok = copy.pragma("integrity_check", { simple: true }),
  keys = copy
    .prepare("select key k from Asset union select key from Render where key is not null")
    .all()
    .map((r) => r.k),
  missing = keys.filter((k) => !existsSync(join(part, "files", k)));
copy.close();
if (ok !== "ok") {
  rmSync(part, { recursive: true, force: true });
  console.error("The copy of the database was damaged, so it was not kept. Please try again.");
  process.exit(1);
}
for (const x of ["app.db-wal", "app.db-shm"]) rmSync(join(part, x), { force: true });
renameSync(part, join(root, name));

const size = (d) =>
  readdirSync(d, { withFileTypes: true }).reduce(
    (n, e) => n + (e.isDirectory() ? size(join(d, e.name)) : statSync(join(d, e.name)).size),
    0,
  );
for (const d of readdirSync(root)
  .filter((d) => NAME.test(d))
  .sort()
  .slice(0, -KEEP))
  rmSync(join(root, d), { recursive: true, force: true });
console.log(
  `Saved ${join(root, name)} (${(size(join(root, name)) / 1048576).toFixed(0)} MB, ${keys.length} files checked).`,
);
if (missing.length) console.log(`${missing.length} files named in the database were not on the disk.`);
if (!process.argv[2])
  console.log(
    "This copy is on the same computer. For real safety, also save one to another drive: npm run backup -- D:\\Reels",
  );
