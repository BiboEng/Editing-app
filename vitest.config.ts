import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": resolve("src") } },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    globalSetup: "tests/unit/setup.ts",
    env: {
      DATABASE_URL: "file:./.tmp/unit/app.db",
      DATA_DIR: "./.tmp/unit/data",
      MODELS_DIR: "./data/models",
      BETTER_AUTH_SECRET: "unit-tests-only-unit-tests-only-0000",
      APP_URL: "http://localhost:3999",
      OPENROUTER_API_KEY: "",
    },
    testTimeout: 30_000,
  },
});
