// Film + style -> a HyperFrames project folder: index.html with the footage as timed clips, the film as JSON, and the
// style's own script that draws everything else. Text only ever travels as JSON and is placed with textContent.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { Film } from "./film";
import { findIcon, iconsFor } from "./icons";
import type { Cutout } from "./matte";
import { KIT, TEMPLATES } from "./paths";
import type { Base, Layer, Rect } from "./picture";
import type { EditPlan } from "./plan";
import type { Style } from "./styles";

/** Font family -> file, weights and slant. Only the ones a style names are copied and declared. */
const FONTS: Record<string, { file: string; weight?: string; style?: string; as?: string }> = {
  Inter: { file: "Inter-Variable.ttf", weight: "100 900" },
  "Inter Tight": { file: "InterTight-Variable.ttf", weight: "100 900" },
  "Inter Tight Italic": { file: "InterTight-Italic-Var.ttf", weight: "100 900", style: "italic", as: "Inter Tight" },
  Geist: { file: "Geist-var.woff2", weight: "100 900" },
  "Geist Mono": { file: "GeistMono-Regular.ttf" },
  Archivo: { file: "Archivo-Variable.ttf", weight: "100 900" },
  "Bebas Neue": { file: "BebasNeue-Regular.ttf" },
  Caveat: { file: "Caveat-700-latin.woff2", weight: "700" },
  "DM Mono": { file: "DMMono-Medium.ttf", weight: "500" },
  "Echo Lead": { file: "EchoLead.ttf" },
  "Echo Heavy": { file: "EchoHeavy.ttf" },
  "Echo Text": { file: "EchoText.ttf" },
  Fraunces: { file: "Fraunces-Italic.woff2", weight: "100 900", style: "italic" },
  "JetBrains Mono": { file: "JetBrainsMono-Regular.ttf", weight: "400" },
  "JetBrains Mono Bold": { file: "JetBrainsMono-Bold.ttf", weight: "700", as: "JetBrains Mono" },
  "Kaushan Script": { file: "KaushanScript-Regular.ttf" },
  "League Gothic": { file: "LeagueGothic.ttf" },
  Lora: { file: "Lora-Italic.ttf", style: "italic" },
  "Playfair Display": { file: "PlayfairDisplay-Variable.ttf", weight: "400 900" },
  "Playfair Italic": {
    file: "PlayfairDisplay-Italic.woff2",
    style: "italic",
    weight: "400 900",
    as: "Playfair Display",
  },
  Poppins: { file: "Poppins-Medium.ttf", weight: "500" },
  "Poppins Bold": { file: "Poppins-Bold.ttf", weight: "700", as: "Poppins" },
  "Poppins Black": { file: "Poppins-Black.ttf", weight: "900", as: "Poppins" },
  Tinos: { file: "Tinos-BoldItalic.ttf", weight: "700", style: "italic" },
  "Tinos Bold": { file: "Tinos-Bold.ttf", weight: "700", as: "Tinos" },
  "Tinos Italic": { file: "Tinos-Italic.ttf", weight: "400", style: "italic", as: "Tinos" },
  Montserrat: { file: "Montserrat-Variable.ttf", weight: "100 900" },
  "DM Serif Display": { file: "DMSerifDisplay-Italic.ttf", style: "italic" },
  "Alex Brush": { file: "AlexBrush-Regular.ttf" },
  "Bodoni Moda": { file: "BodoniModa-Variable.ttf", weight: "400 900" },
  Anton: { file: "Anton-Regular.ttf" },
};

export interface Media {
  base: Base | null;
  soft: Layer | null;
  room: Layer | null;
  portrait: string | null;
  cut: Cutout | null;
  clips: Record<string, Layer & { s: number; e: number }>;
  face: Rect | null;
  light: boolean;
  hair: number;
}

const json = (v: unknown) =>
  JSON.stringify(v).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
const T = (n: number) => String(+n.toFixed(5));
const names = (v: unknown, out: string[] = []): string[] => {
  if (Array.isArray(v)) v.forEach((x) => names(x, out));
  else if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v)) {
      if (k === "icon" && typeof x === "string") out.push(x);
      else names(x, out);
    }
  return out;
};

/**
 * No blank dots. A tile whose icon we don't have shows its name instead, and in lists the row simply has no icon.
 */
export function nameIcons(film: Film) {
  type Named = { text?: string; title?: string; icon?: string | null };
  for (const s of film.scenes) {
    const g = s.graphic as { type: string; items?: Named[]; lines?: Named[]; notes?: Named[] } | null;
    for (const x of [...(g?.items ?? []), ...(Array.isArray(g?.lines) ? g.lines : []), ...(g?.notes ?? [])]) {
      if (!x || typeof x !== "object" || (x.icon && findIcon(x.icon))) continue;
      x.icon =
        g!.type === "icons" && x.text
          ? findIcon(x.text)
            ? x.text
            : `word:${x.text}`
          : g!.type === "phone"
            ? "bell"
            : null;
    }
  }
}

export function compose(dir: string, film: Film, plan: EditPlan, style: Style, media: Media) {
  nameIcons(film);
  const src = join(TEMPLATES, style.id),
    take = (from: string, to: string) => {
      mkdirSync(dirname(join(dir, to)), { recursive: true });
      copyFileSync(from, join(dir, to));
    };
  mkdirSync(join(dir, "media"), { recursive: true });
  for (const f of ["kit.js", "kit.css", "graphics.js", "scenes.js"]) take(join(KIT, f), f);
  for (const f of ["style.js", "style.css"]) take(join(src, f), f);
  for (const a of style.assets) take(join(a.startsWith("_kit/") ? TEMPLATES : src, a), `assets/${basename(a)}`);
  const faces = [...new Set(["Inter", "Inter Tight", ...style.fonts])].map((n) => {
    const f = FONTS[n];
    if (!f) throw new Error(`${style.id}: no font called ${n}`);
    take(join(KIT, "fonts", f.file), `fonts/${f.file}`);
    return `@font-face{font-family:"${f.as ?? n}";src:url("fonts/${f.file}");font-weight:${f.weight ?? "400"};font-style:${f.style ?? "normal"};font-display:block}`;
  });

  const move = (file: string) => {
    const to = `media/${basename(file)}`;
    if (join(dir, to) !== file && !existsSync(join(dir, to))) copyFileSync(file, join(dir, to));
    return to;
  };
  let n = 0;
  const clip = (file: string, s: number, e: number, from = 0) =>
    `<video id="v${++n}" src="${move(file)}" muted playsinline data-start="${T(s)}" data-duration="${T(Math.max(1 / 30, e - s))}" data-media-start="${T(from)}" data-track-index="${n}"></video>`;
  const parts: string[] = [];
  if (media.base && style.layers.base)
    parts.push(`<div class="layer" id="L-base">${clip(media.base.file, 0, film.seconds)}</div>`);
  if (media.soft) parts.push(`<div class="fillvid" id="L-soft">${clip(media.soft.file, 0, film.seconds)}</div>`);
  if (media.room) parts.push(`<div class="fillvid" id="L-room"><img src="${move(media.room.file)}" alt=""></div>`);
  if (media.portrait)
    parts.push(`<div class="fillvid" id="L-portrait"><img src="${move(media.portrait)}" alt=""></div>`);
  if (media.cut)
    for (const c of media.cut.parts) {
      const r = media.cut.rect;
      parts.push(
        `<div class="layer layer-cut" style="left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px">${clip(c.file, c.s, Math.min(c.e, film.seconds))}</div>`,
      );
    }
  for (const [id, c] of Object.entries(media.clips))
    parts.push(`<div class="fillvid" id="L-${id}">${clip(c.file, c.s, Math.min(c.e, film.seconds))}</div>`);
  const wide = film.aspect === "16:9" ? "h" : "v",
    peaks = JSON.parse(readFileSync(join(KIT, "burns", wide, "burns.json"), "utf8")) as Record<
      string,
      { frames: number; peak_frame: number }
    >;
  film.burns.forEach((b, k) => {
    const p = peaks[`${b.clip}.mp4`]!,
      s = b.t - p.peak_frame / film.fps,
      skip = Math.max(0, -s);
    parts.push(
      `<div class="burn" id="B${k}">${clip(join(KIT, "burns", wide, `${b.clip}.mp4`), Math.max(0, s), Math.min(film.seconds, s + p.frames / film.fps), skip)}</div>`,
    );
  });

  const data = {
    ...film,
    icons: iconsFor(names(film.scenes), style.icons),
    clips: Object.fromEntries(Object.entries(media.clips).map(([k, c]) => [k, { w: c.w, h: c.h }])),
    base: media.base
      ? {
          w: media.base.w,
          h: media.base.h,
          faces: media.base.faces,
          boxes: media.base.boxes,
          face: media.face,
          light: media.light,
          hair: +media.hair.toFixed(3),
        }
      : null,
    cut: media.cut ? { rect: media.cut.rect, parts: media.cut.parts.map((p) => ({ s: p.s, e: p.e })) } : null,
    soft: !!media.soft,
    look: {
      accent: plan.look.accent ?? style.accent,
      custom: !!plan.look.accent,
      variant: plan.look.variant ?? style.variants[0]?.id ?? null,
      captions: plan.captions,
    },
    title: plan.title,
  };
  writeFileSync(
    join(dir, "index.html"),
    `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Film</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; form-action 'none'">
<style>${faces.join("\n")}</style><link rel="stylesheet" href="kit.css"><link rel="stylesheet" href="style.css"></head>
<body><div id="root" class="${style.id} a${film.aspect.replace(":", "x")}" data-composition-id="root" data-width="${film.w}" data-height="${film.h}" data-start="0" data-duration="${T(film.seconds)}" data-fps="${film.fps}" style="width:${film.w}px;height:${film.h}px">
<svg width="0" height="0" style="position:absolute"><defs id="defs"></defs></svg>
<div id="stage"></div>
${parts.join("\n")}
</div>
<script type="application/json" id="film">${json(data)}</script>
<script src="kit.js"></script><script src="graphics.js"></script><script src="scenes.js"></script><script src="style.js"></script>
</body></html>
`,
  );
  writeFileSync(
    join(dir, "hyperframes.json"),
    JSON.stringify({ name: `${style.id}-${film.aspect.replace(":", "x")}` }),
  );
  writeFileSync(join(dir, "plan.json"), JSON.stringify(plan, null, 1));
  return data;
}
