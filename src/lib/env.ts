// Settings, read once. Only server code and the worker import this file.
import { resolve } from "node:path";

if (!process.env.NEXT_RUNTIME) {
  try {
    process.loadEnvFile();
  } catch {
    /* no .env: defaults */
  }
}
const num = (k: string, d: number) => {
  const v = Number(process.env[k]);
  return Number.isFinite(v) && process.env[k] ? v : d;
};

export const env = {
  get openRouterKey() {
    return process.env.OPENROUTER_API_KEY?.trim() || "";
  },
  openRouterUrl: (process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/$/, ""),
  planModel: process.env.AI_PLAN_MODEL || "anthropic/claude-haiku-5.5",
  watchModel: process.env.AI_WATCH_MODEL || "google/gemini-3.1-flash-lite",
  appUrl: process.env.APP_URL || "http://localhost:3000",
  authSecret: process.env.BETTER_AUTH_SECRET || "",
  databaseUrl: process.env.DATABASE_URL || "file:./data/app.db",
  dataDir: resolve(process.env.DATA_DIR || "./data"),
  storage: process.env.STORAGE_DRIVER || "local",
  maxSeconds: num("MAX_UPLOAD_SECONDS", 120),
  maxMb: num("MAX_UPLOAD_MB", 1024),
  maxFiles: num("MAX_FILES_PER_PROJECT", 8),
  signupCredits: num("SIGNUP_CREDITS", 10),
  freeChanges: num("FREE_CHANGES", 2),
  /** `npm run practice`: a stand-in with fixed rules replies instead of the AI, and every page says so. */
  practice: process.env.PRACTICE_MODE === "1",
  renderSlots: Math.max(1, num("WORKER_CONCURRENCY", 1)),
};
