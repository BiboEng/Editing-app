import { join, resolve } from "node:path";

export const ROOT = resolve(process.env.APP_ROOT || process.cwd());
export const DATA = resolve(ROOT, process.env.DATA_DIR || "./data");
export const MODELS = process.env.MODELS_DIR ? resolve(process.env.MODELS_DIR) : join(DATA, "models");
export const TEMPLATES = join(ROOT, "templates");
export const KIT = join(TEMPLATES, "_kit");
