import { join, resolve } from "node:path";

export const ROOT = resolve(process.env.APP_ROOT || process.cwd());
export const DATA = resolve(ROOT, process.env.DATA_DIR || "./data");
export const MODELS = join(DATA, "models");
export const TEMPLATES = join(ROOT, "templates");
export const KIT = join(TEMPLATES, "_kit");
