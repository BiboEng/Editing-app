// Icons and logos for a film. Names the plan asks for are matched against two bundled sets: Simple Icons (CC0) for
// real products and Lucide (ISC) for everything else. An unknown name becomes a plain dot, never a made-up logo.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { KIT, ROOT } from "./paths";

export interface Icon {
  svg: string;
  logo: boolean;
  color?: string;
}
const LUCIDE = join(ROOT, "node_modules/lucide-static/icons"),
  SIMPLE = join(ROOT, "node_modules/simple-icons");
let brands: Map<string, { hex: string; file: string; own?: boolean }> | null = null;
const flat = (s: string) =>
  s
    .toLowerCase()
    .replace(/\+/g, "plus")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "");

function loadBrands() {
  if (brands) return brands;
  brands = new Map();
  const list = JSON.parse(readFileSync(join(SIMPLE, "data/simple-icons.json"), "utf8")) as
    { title: string; hex: string; slug?: string }[] | { icons: { title: string; hex: string; slug?: string }[] };
  for (const i of Array.isArray(list) ? list : list.icons) {
    const slug = i.slug ?? flat(i.title),
      file = join(SIMPLE, "icons", `${slug}.svg`);
    brands.set(flat(i.title), { hex: i.hex, file });
    brands.set(slug, { hex: i.hex, file });
  }
  // A few well-known marks are not in Simple Icons. These ship with reels-edit.
  for (const f of readdirSync(join(KIT, "logos"))) {
    const k = flat(f.replace(/\.svg$/, ""));
    if (!brands.has(k) && !["app", "corner", "chat", "files", "mail", "notes", "slides"].includes(k))
      brands.set(k, { hex: "", file: join(KIT, "logos", f), own: true });
  }
  return brands;
}
/** Words that are also product names. They only count as a logo when the plan says "logo:". */
const COMMON = new Set([
  "apple",
  "square",
  "ring",
  "target",
  "signal",
  "wish",
  "medium",
  "buffer",
  "notion",
  "linear",
  "slack",
  "stripe",
  "zoom",
  "discover",
  "chase",
  "gap",
  "shell",
  "ford",
  "visa",
  "nest",
  "echo",
  "box",
  "dash",
  "make",
  "node",
  "python",
  "rust",
  "go",
  "swift",
  "ruby",
  "java",
  "x",
  "meta",
  "threads",
  "steam",
  "epic",
  "unity",
  "bit",
  "hive",
  "spring",
  "express",
  "monday",
  "indeed",
  "fiverr",
  "patreon",
  "substack",
  "ghost",
  "coffee",
  "home",
  "house",
  "star",
  "sun",
  "clock",
  "phone",
  "mail",
  "camera",
  "music",
  "video",
  "cloud",
]);
const WORDS: Record<string, string> = {
  money: "dollar-sign",
  dollar: "dollar-sign",
  cash: "banknote",
  time: "clock",
  phone: "phone",
  call: "phone",
  message: "message-circle",
  chat: "message-circle",
  email: "mail",
  growth: "trending-up",
  chart: "bar-chart-3",
  idea: "lightbulb",
  warning: "triangle-alert",
  check: "check",
  done: "circle-check",
  home: "house",
  person: "user",
  people: "users",
  team: "users",
  customer: "user",
  search: "search",
  settings: "settings",
  gear: "settings",
  ai: "sparkles",
  robot: "bot",
  world: "globe",
  website: "globe",
  web: "globe",
  photo: "image",
  picture: "image",
  movie: "video",
  film: "film",
  food: "utensils",
  bread: "wheat",
  shop: "store",
  store: "store",
  cart: "shopping-cart",
  book: "book-open",
  school: "graduation-cap",
  learn: "graduation-cap",
  health: "heart-pulse",
  heart: "heart",
  fire: "flame",
  water: "droplet",
  temperature: "thermometer",
  computer: "monitor",
  laptop: "laptop",
  code: "code",
  rocket: "rocket",
  car: "car",
  plane: "plane",
  map: "map-pin",
  place: "map-pin",
  calendar: "calendar",
  key: "key-round",
  secure: "shield-check",
  security: "shield-check",
  trash: "trash-2",
  gift: "gift",
  tool: "wrench",
  tools: "wrench",
  build: "hammer",
  science: "flask-conical",
  space: "rocket",
  moon: "moon",
  hardware: "cpu",
  data: "database",
  file: "file-text",
  document: "file-text",
  list: "list-checks",
  speed: "gauge",
  fast: "zap",
  power: "zap",
  music: "music",
  voice: "mic",
  sound: "volume-2",
  camera: "camera",
  stop: "circle-x",
  no: "circle-x",
  bad: "circle-x",
  start: "play",
  question: "circle-help",
  pencil: "pencil",
  write: "pencil",
  paint: "palette",
  design: "palette",
  animal: "paw-print",
  fox: "paw-print",
  wolf: "paw-print",
  bear: "paw-print",
  lion: "paw-print",
  pet: "paw-print",
  fruit: "apple",
  plant: "sprout",
  vine: "sprout",
  garden: "sprout",
  tree: "tree-pine",
};

const clean = (s: string) =>
  s
    .replace(/<\?xml[^>]*>|<!--[\s\S]*?-->|<title>[\s\S]*?<\/title>/g, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\s(on\w+)="[^"]*"/gi, "")
    .trim();
const tooPale = (hex: string) => {
  const n = parseInt(hex, 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 232;
};

export function findIcon(name: string): Icon | null {
  const raw = name.trim(),
    asked = /^logo:/i.test(raw),
    // The AI sometimes files a name under a group: "animal:fox", "fruit:grape".
    bare = raw.replace(/^[a-z -]+:/i, "").trim(),
    key = flat(bare);
  if (!key) return null;
  const slug = bare
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, ""),
    one = slug.replace(/s$/, ""),
    plain = [slug, WORDS[slug], one, WORDS[one]].find((s) => s && existsSync(join(LUCIDE, `${s}.svg`)));
  // A plain word is a plain icon first. "zap" is a lightning bolt, not the product called ZAP.
  if (asked || (!plain && !COMMON.has(key))) {
    const b = loadBrands().get(key);
    if (b && existsSync(b.file)) {
      const svg = clean(readFileSync(b.file, "utf8"));
      return b.own
        ? { svg, logo: true }
        : {
            svg: svg.replace("<svg", '<svg fill="currentColor"'),
            logo: true,
            color: tooPale(b.hex) ? "#111111" : `#${b.hex}`,
          };
    }
    if (asked) return null;
  }
  for (const s of [plain, ...slug.split("-").flatMap((p) => [WORDS[p], p])])
    if (s && existsSync(join(LUCIDE, `${s}.svg`)))
      return { svg: clean(readFileSync(join(LUCIDE, `${s}.svg`), "utf8")).replace(/class="[^"]*"/, ""), logo: false };
  return null;
}
export const DOT: Icon = {
  svg: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="6"/></svg>',
  logo: false,
};

/** Every icon a film can need, keyed by the name used in the plan. */
export function iconsFor(names: Iterable<string>, always: string[] = []): Record<string, Icon> {
  const out: Record<string, Icon> = { dot: DOT };
  for (const n of new Set([...names, ...always])) out[n] = findIcon(n) ?? DOT;
  return out;
}
