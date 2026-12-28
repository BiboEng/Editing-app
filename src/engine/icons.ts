// Icons and logos for a film. Names the plan asks for are matched against two bundled sets: Simple Icons (CC0) for
// real products and Lucide (ISC) for everything else. An unknown name becomes a plain dot, never a made-up logo.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { KIT, ROOT } from "./paths";

export interface Icon {
  svg: string;
  logo: boolean;
  color?: string;
  /** A name in plain letters, for products whose logo we don't have. `letter` is its first letter. */
  word?: boolean;
  letter?: string;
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
  desktop: "monitor",
  pc: "monitor",
  software: "app-window",
  app: "app-window",
  apps: "layout-grid",
  storage: "hard-drive",
  insurance: "shield-check",
  internet: "globe",
  online: "globe",
  maintenance: "wrench",
  repair: "wrench",
  ride: "car",
  taxi: "car",
  buy: "shopping-cart",
  buying: "shopping-cart",
  price: "tag",
  viral: "flame",
  traffic: "trending-up",
  business: "briefcase",
  work: "briefcase",
  job: "briefcase",
  company: "building-2",
  office: "building-2",
  student: "graduation-cap",
  news: "newspaper",
  win: "trophy",
  sleep: "moon",
  love: "heart",
  location: "map-pin",
  travel: "plane",
  delivery: "truck",
  doctor: "stethoscope",
  medicine: "pill",
  game: "gamepad-2",
  tv: "tv",
  notification: "bell",
  upload: "upload",
  download: "download",
  link: "link",
  lock: "lock",
  battery: "battery-full",
  wifi: "wifi",
  brain: "brain",
  sad: "frown",
  happy: "smile",
};
let tags: Map<string, string> | null = null;
/** Lucide's own search words: "storage" finds an archive box. The plainest name wins. */
function tagged(word: string) {
  if (!tags) {
    tags = new Map();
    const all = JSON.parse(readFileSync(join(LUCIDE, "../tags.json"), "utf8")) as Record<string, string[]>;
    for (const name of Object.keys(all).sort((a, b) => a.length - b.length || a.localeCompare(b)))
      for (const t of all[name]!) if (!tags.has(t.toLowerCase())) tags.set(t.toLowerCase(), name);
  }
  return tags.get(word);
}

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
  for (const s of [plain, ...slug.split("-").flatMap((p) => [WORDS[p], p]), tagged(slug), tagged(one)])
    if (s && existsSync(join(LUCIDE, `${s}.svg`)))
      return { svg: clean(readFileSync(join(LUCIDE, `${s}.svg`), "utf8")).replace(/class="[^"]*"/, ""), logo: false };
  return null;
}
const xml = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const letters = (lines: string[]) => {
  const long = Math.max(...lines.map((l) => [...l].length)),
    size = Math.min(56, 100 / (0.64 * long), 92 / lines.length);
  return `<svg viewBox="0 0 100 100" style="overflow:visible">${lines
    .map(
      (l, i) =>
        `<text x="50" y="${(50 + (i - (lines.length - 1) / 2) * size * 1.05 + size * 0.35).toFixed(1)}" text-anchor="middle" font-family="Inter Tight, Inter, sans-serif" font-weight="700" font-size="${size.toFixed(1)}" letter-spacing="-0.02em" fill="currentColor">${xml(l)}</text>`,
    )
    .join("")}</svg>`;
};
/** A product or thing we have no picture of, as its own name in plain type. Never a drawing that pretends to be a logo. */
export const wordmark = (name: string): Icon => {
  const words = name.trim().split(/\s+/).slice(0, 2);
  return { svg: letters(words), logo: false, word: true, letter: letters([[...words[0]!][0]!.toUpperCase()]) };
};
export const DOT: Icon = {
  svg: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="6"/></svg>',
  logo: false,
};

/** Every icon a film can need, keyed by the name used in the plan. */
export function iconsFor(names: Iterable<string>, always: string[] = []): Record<string, Icon> {
  const out: Record<string, Icon> = { dot: DOT };
  for (const n of new Set([...names, ...always]))
    out[n] = findIcon(n) ?? (n.startsWith("word:") ? wordmark(n.slice(5)) : DOT);
  return out;
}
