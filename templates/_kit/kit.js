// The template kit. Every style is drawn with it.
//
// The film (shots, words, scenes, colours) arrives as JSON in <script id="film">. A style's build() creates its
// elements once and says how they move. After that every frame is a pure function of time: render(t) gives the same
// picture whether it is reached forwards, backwards or by a jump, which is what lets several browsers draw one video.
(function () {
"use strict";
const film = JSON.parse(document.getElementById("film").textContent);
const W = film.w, H = film.h, END = film.seconds, FPS = film.fps, V = film.aspect === "9:16", SQ = film.aspect === "1:1", WIDE = film.aspect === "16:9";
/** One value per shape: vertical, square, wide. */
const pick = (v, s, w) => (V ? v : SQ ? s : w);
/** Where anything that must be read may sit. On vertical video the apps cover the rest. */
const SAFE = pick({ x: 100, y: 270, w: 880, h: 1320 }, { x: 60, y: 60, w: 960, h: 960 }, { x: 100, y: 60, w: 1720, h: 960 });

/* ---------- numbers ---------- */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, p) => a + (b - a) * p;
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const bez = (x1, y1, x2, y2) => { const f = (a, b, u) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3; return (x) => { if (x <= 0) return 0; if (x >= 1) return 1; let lo = 0, hi = 1, u = x; for (let i = 0; i < 22; i++) { const v = f(x1, x2, u); if (Math.abs(v - x) < 1e-5) break; if (v < x) lo = u; else hi = u; u = (lo + hi) / 2; } return f(y1, y2, u); }; };
/** Damped spring that reaches 1. `d` below 1 overshoots. */
const spring = (d = 0.72, n = 2.1) => (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.exp(-d * n * 2 * Math.PI * x * 0.55) * Math.cos(Math.sqrt(1 - d * d) * n * 2 * Math.PI * x * 0.55) * (1 - x * x * x));
const E = {
  lin: (x) => x, in2: (x) => x * x, in3: (x) => x ** 3, out2: (x) => 1 - (1 - x) ** 2, out3: (x) => 1 - (1 - x) ** 3, out4: (x) => 1 - (1 - x) ** 4, io2: (x) => (x < 0.5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2), io3: (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2), sine: (x) => 0.5 - Math.cos(Math.PI * x) / 2,
  land: bez(0.16, 1, 0.3, 1), heavy: bez(0.65, 0, 0.2, 1), glide: bez(0.42, 0, 0.2, 1), leave: bez(0.5, 0, 0.9, 0.4), whip: bez(0.8, 0, 0.12, 1), back: (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2, pop: spring(0.62, 2), soft: spring(0.85, 1.8),
};
const ease = (e) => (typeof e === "function" ? e : E[e] || E.out3);

/* ---------- animated elements ---------- */
const BASE = { x: 0, y: 0, z: 0, xp: 0, yp: 0, s: 1, sx: 1, sy: 1, r: 0, rx: 0, ry: 0, kx: 0, o: 1, blur: 0, bx: 0, by: 0, br: 1, sat: 1, ct: 0, cr: 0, cb: 0, cl: 0, rad: null, w: null, h: null, left: null, top: null, dash: null, ls: null };
const nodes = [], drives = [], byEl = new WeakMap();
class Node {
  constructor(el) { this.el = el; this.base = {}; this.seg = {}; this.a = -1; this.b = 1e9; this.vis = null; this.was = {}; nodes.push(this); }
  /** Resting values. x, y px; xp, yp % of its size; s scale; r degrees; o opacity; blur px; ct cr cb cl = clip % from each side. */
  set(p) { Object.assign(this.base, p); this.ok = false; return this; }
  show(a, b = 1e9) { this.a = a; this.b = b; this.when = null; return this; }
  /** Visible in several stretches: [[a, b], ...] */
  shows(list) { this.when = list; return this; }
  on(t) { return this.when ? this.when.some(([a, b]) => t >= a - 1e-6 && t < b - 1e-6) : t >= this.a - 1e-6 && t < this.b - 1e-6; }
  add(t, d, p, e, name) { this.ok = false; for (const k in p) (this.seg[k] ??= []).push({ t, d: Math.max(1e-4, d), [name]: p[k], e: ease(e) }); return this; }
  to(t, d, p, e) { return this.add(t, d, p, e, "tv"); }
  /** Start somewhere else and move to the resting value. Before `t` it waits at the start. */
  from(t, d, p, e) { return this.add(t, d, p, e, "fv"); }
  /** Work out where every move starts and ends. Runs again by itself after a change, so it can be asked at any time. */
  done() {
    this.ok = true; this.keys = [...new Set([...Object.keys(this.base), ...Object.keys(this.seg)])];
    for (const k in this.seg) {
      const s = this.seg[k].sort((a, b) => a.t - b.t), rest = this.base[k] ?? BASE[k] ?? 0; let prev = null;
      for (const g of s) { const now = prev ? lerp(prev.f, prev.v, prev.e(clamp((g.t - prev.t) / prev.d))) : rest; g.f = g.fv ?? now; g.v = g.tv ?? (prev ? prev.v : rest); prev = g; }
      s.hold = s[0].f;
    }
  }
  val(k, t) { if (!this.ok) this.done(); const s = this.seg[k]; if (!s) return this.base[k] ?? BASE[k]; if (t <= s[0].t) return s.hold; let i = s.length - 1; while (i > 0 && s[i].t > t) i--; const g = s[i]; return lerp(g.f, g.v, g.e(clamp((t - g.t) / g.d))); }
  draw(t) {
    const vis = this.on(t);
    if (vis !== this.vis) { this.vis = vis; this.el.style.display = vis ? "" : "none"; }
    if (!vis) return; if (!this.ok) this.done();
    const c = {}; for (const k of this.keys) c[k] = this.val(k, t);
    const g = (k) => c[k] ?? BASE[k], st = this.el.style, put = (name, v) => { if (this.was[name] !== v) { this.was[name] = v; st.setProperty(name, v); } }, n = (v) => +v.toFixed(3);
    let m = ""; if (g("x") || g("y") || g("z")) m += `translate3d(${n(g("x"))}px,${n(g("y"))}px,${n(g("z"))}px)`; if (g("xp") || g("yp")) m += `translate(${n(g("xp"))}%,${n(g("yp"))}%)`; if (g("r")) m += `rotate(${n(g("r"))}deg)`; if (g("rx")) m += `rotateX(${n(g("rx"))}deg)`; if (g("ry")) m += `rotateY(${n(g("ry"))}deg)`; if (g("kx")) m += `skewX(${n(g("kx"))}deg)`;
    const sx = g("s") * g("sx"), sy = g("s") * g("sy"); if (sx !== 1 || sy !== 1) m += `scale(${+Math.max(0, sx).toFixed(4)},${+Math.max(0, sy).toFixed(4)})`; put("transform", m || "none");
    if ("o" in c) put("opacity", String(n(clamp(c.o)))); if ("rad" in c) put("border-radius", n(c.rad) + "px"); if ("w" in c) put("width", n(c.w) + "px"); if ("h" in c) put("height", n(c.h) + "px"); if ("left" in c) put("left", n(c.left) + "px"); if ("top" in c) put("top", n(c.top) + "px"); if ("dash" in c) put("stroke-dashoffset", String(+c.dash.toFixed(4))); if ("ls" in c) put("letter-spacing", c.ls.toFixed(4) + "em");
    if ("blur" in c || "br" in c || "sat" in c || "bx" in c || "by" in c) { const b = Math.max(0, g("blur")), sm = smear(Math.abs(g("bx")), Math.abs(g("by"))); put("filter", ((b > 0.25 ? `blur(${b.toFixed(2)}px) ` : "") + sm + (g("br") !== 1 ? `brightness(${g("br").toFixed(3)}) ` : "") + (g("sat") !== 1 ? `saturate(${g("sat").toFixed(3)})` : "")).trim() || "none"); }
    if ("ct" in c || "cr" in c || "cb" in c || "cl" in c) { const v = [g("ct"), g("cr"), g("cb"), g("cl")]; put("clip-path", v.some((q) => q > 0.01) ? `inset(${v.map((q) => n(Math.max(0, q)) + "%").join(" ")})` : "none"); }
  }
}
/** Blur along one direction, for things that move fast. A few fixed strengths, so the browser is not given a new filter every frame. */
const smears = new Map();
function smear(x, y) { const q = (v) => (v < 2 ? 0 : v < 5 ? 4 : v < 11 ? 8 : v < 20 ? 15 : v < 34 ? 26 : 44), a = q(x), b = q(y); if (!a && !b) return ""; const id = `sm${a}-${b}`; if (!smears.has(id)) { smears.set(id, 1); defs.insertAdjacentHTML("beforeend", `<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${a} ${b}"/></filter>`); } return `url(#${id}) `; }

/** The animated wrapper for an element. */
const N = (el) => { let n = byEl.get(el); if (!n) byEl.set(el, (n = new Node(el))); return n; };
/** Call fn(progress, t) while time passes from a to b. It is also called once at each end, so jumps land right. */
const drive = (a, b, fn, e = "lin") => { drives.push({ a, b, fn, e: ease(e), last: null }); };
const tick = (fn, a = 0, b = END) => { drives.push({ a, b, fn: (p, t) => fn(t), e: E.lin, live: true, last: null }); };
/** A bare value over time, for things that are not elements. */
const track = (base) => { const n = new Node(document.createElement("i")); n.base.o = base; n.at = (t) => n.val("o", t); return n; };

/* ---------- elements ---------- */
const root = document.getElementById("root"), stage = document.getElementById("stage"), defs = document.getElementById("defs");
/** el(parent, "div.card.big", {style, text}) */
function el(parent, spec, o = {}) {
  const [tag, ...cls] = spec.split("."), e = document.createElement(tag || "div"); if (cls.length) e.className = cls.join(" ");
  if (typeof o === "string") o = { text: o };
  if (o.text !== undefined) e.textContent = o.text;
  if (o.at) { const r = o.at; Object.assign(e.style, { position: "absolute", left: r.x + "px", top: r.y + "px", ...(r.w !== undefined ? { width: r.w + "px" } : {}), ...(r.h !== undefined ? { height: r.h + "px" } : {}) }); }
  if (o.style) for (const k in o.style) (k.startsWith("--") ? e.style.setProperty(k, o.style[k]) : (e.style[k] = typeof o.style[k] === "number" && !/opacity|zIndex|fontWeight|lineHeight|flex/.test(k) ? o.style[k] + "px" : o.style[k]));
  if (o.audit) e.dataset.audit = o.audit;
  (parent || stage).appendChild(e); return e;
}
/** Drawn shapes. `inner` is written by the style itself, never by a person. */
function svg(parent, w, h, inner, o = {}) { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", o.box || `0 0 ${w} ${h}`); s.setAttribute("width", w); s.setAttribute("height", h); s.setAttribute("fill", "none"); if (o.cls) s.setAttribute("class", o.cls); s.style.overflow = "visible"; if (o.at) Object.assign(s.style, { position: "absolute", left: o.at.x + "px", top: o.at.y + "px" }); s.innerHTML = inner; (parent || stage).appendChild(s); return s; }
/** An icon or logo from the film's own set. */
function icon(parent, name, size, o = {}) { const i = film.icons[name] || film.icons.dot, b = el(parent, "span.ic" + (o.cls ? "." + o.cls : "")); Object.assign(b.style, { width: size + "px", height: size + "px" }); if (o.color) b.style.color = o.color; b.innerHTML = i.word && !o.name ? i.letter : i.svg; if (i.word && o.name) b.style.transform = `scale(${o.name})`; const s = b.firstElementChild; if (s) { s.setAttribute("width", "100%"); s.setAttribute("height", "100%"); if (o.stroke && !i.logo) s.setAttribute("stroke-width", o.stroke); } if (i.logo && !o.mono) b.style.color = o.color || i.color || "currentColor"; return b; }
const isLogo = (name) => !!(film.icons[name] && film.icons[name].logo);

/** Words as separate boxes that still wrap like normal text. */
function words(parent, list, cls = "w") { return list.map((w, i) => { if (i) parent.appendChild(document.createTextNode(" ")); const s = el(parent, "span." + cls, { text: typeof w === "string" ? w : w.t }); s.style.display = "inline-block"; if (w.key) s.classList.add("key"); return s; }); }
const split = (txt) => String(txt).trim().split(/\s+/).filter(Boolean);
/** One box per letter, kept together by word so lines never break inside one. */
function chars(parent, txt, cls = "c") { const out = []; split(txt).forEach((w, i) => { if (i) parent.appendChild(document.createTextNode(" ")); const b = el(parent, "span.cw"); b.style.display = "inline-block"; b.style.whiteSpace = "nowrap"; for (const ch of w) { const c = el(b, "span." + cls, { text: ch }); c.style.display = "inline-block"; out.push(c); } }); return out; }
/** Make text as large as asked, or as large as fits. Returns the size used. */
function fit(e, size, w, h = 1e6, min = 22) { const ok = (s) => { e.style.fontSize = s + "px"; return e.scrollWidth <= w + 1 && e.scrollHeight <= h + 1 && [...e.children].every((c) => c.offsetWidth <= w + 1); }; if (ok(size)) return size; let lo = min, hi = size; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; } e.style.fontSize = Math.floor(lo) + "px"; return Math.floor(lo); }
/** Shrink a finished block to its space and centre it there. */
function place(e, r, o = {}) { const w = e.offsetWidth, h = e.offsetHeight, z = Math.min(o.max || 1, r.w / Math.max(1, w), r.h / Math.max(1, h)), ax = o.ax ?? 0.5, ay = o.ay ?? 0.5; Object.assign(e.style, { position: "absolute", left: r.x + (r.w - w * z) * ax + "px", top: r.y + (r.h - h * z) * ay + "px", transformOrigin: "0 0" }); const hold = N(e).set({ s: z }); hold.z0 = z; return { z, x: r.x + (r.w - w * z) * ax, y: r.y + (r.h - h * z) * ay, w: w * z, h: h * z }; }

/* ---------- sound ---------- */
const cues = [];
/** Ask for an effect whose loudest moment lands at t. */
const sfx = (t, name, v = 0.3) => { if (t >= 0 && t < END) cues.push({ t: +t.toFixed(3), name, v }); };

/* ---------- the footage ---------- */
const shotAt = (t) => { let k = 0; const s = film.shots; while (k < s.length - 1 && t >= s[k + 1].s - 1e-4) k++; return k; };
const cams = [];
/**
 * The speaker's picture. A view says which part of the screen it fills, where in it the face goes and how large the
 * face is. The camera works out the crop for each shot, so the face stays put across cuts and never leaves the frame.
 */
class Cam {
  constructor(o = {}) {
    this.o = o; const b = film.base; this.box = el(o.parent || stage, "div.cam" + (o.cls ? "." + o.cls : "")); this.in = el(this.box, "div.vbox"); Object.assign(this.in.style, { width: b.w + "px", height: b.h + "px" });
    if (o.cut) { for (const c of document.querySelectorAll(".layer-cut")) { this.in.appendChild(c); } } else { const l = document.getElementById(o.layer || "L-base"); if (l) this.in.appendChild(l); }
    this.views = []; this.zoomN = track(1); this.xN = track(0); this.yN = track(0); this.like = o.like || null; cams.push(this); if (o.show) N(this.box).show(...o.show);
  }
  /** rect {x,y,w,h}, face [across, down] inside it (0-1), size = face height as part of the rect's height, rad corner radius. */
  view(t, v, d = 0, e = "heavy") { this.views.push({ t, d, e: ease(e), rect: { x: 0, y: 0, w: W, h: H }, face: [0.5, 0.4], size: 0.2, rad: 0, max: 2.2, ...v }); this.views.sort((a, b) => a.t - b.t); return this; }
  zoom(t, z, d = 0.5, e = "glide") { this.zoomN.to(t, d, { o: z }, e); return this; }
  push(a, b, z0, z1, e = "lin") { this.zoomN.to(a, 1e-3, { o: z0 }).to(a + 2e-3, b - a, { o: z1 }, e); return this; }
  slide(t, x, d = 0.6, e = "heavy") { this.xN.to(t, d, { o: x }, e); return this; }
  /** Scale and position of one view for one shot. */
  solve(v, k) {
    const b = film.base, box = b.boxes[k] || { x: 0, y: 0, w: b.w, h: b.h }, f = b.faces[k] || b.face || { x: box.x + box.w * 0.4, y: box.y + box.h * 0.18, w: box.w * 0.2, h: box.h * 0.24 }, r = v.rect;
    if (this.o.free) { const cx = f.x + f.w / 2, cy = f.y + f.h / 2, py = r.y + v.face[1] * r.h, z = Math.max((v.size * r.h) / f.h, (r.y + r.h + 4 - py) / Math.max(1, box.y + box.h - cy)); return { z, px: r.x + v.face[0] * r.w, py, cx, cy, f, box }; }
    // Close enough that the picture still reaches the bottom of its frame with the face where the view wants it.
    const cover = Math.max(r.w / box.w, r.h / box.h), low = ((1 - v.face[1]) * r.h) / Math.max(1, box.y + box.h - f.y - f.h / 2), z = clamp(Math.max((v.size * r.h) / f.h, low), cover, Math.max(cover, cover * v.max)), cx = f.x + f.w / 2, cy = f.y + f.h / 2;
    return { z, px: r.x + clamp(v.face[0] * r.w, r.w - (box.x + box.w - cx) * z, (cx - box.x) * z), py: r.y + clamp(v.face[1] * r.h, r.h - (box.y + box.h - cy) * z, (cy - box.y) * z), cx, cy, f, box };
  }
  at(t) {
    if (this.like) return this.like.at(t);
    const k = shotAt(t), vs = this.views; let i = vs.length - 1; while (i > 0 && vs[i].t > t) i--;
    const v = vs[i], A = this.solve(v, k); let rect = { ...v.rect }, rad = v.rad, z = A.z, px = A.px, py = A.py, dim = v.dim || 0;
    const p = i > 0 && v.d ? v.e(clamp((t - v.t) / v.d)) : 1;
    if (p < 1) { const u = vs[i - 1], B = this.solve(u, k); for (const q of ["x", "y", "w", "h"]) rect[q] = lerp(u.rect[q], v.rect[q], p); rad = lerp(u.rad, v.rad, p); z = Math.exp(lerp(Math.log(B.z), Math.log(A.z), p)); px = lerp(B.px, A.px, p); py = lerp(B.py, A.py, p); dim = lerp(u.dim || 0, dim, p); }
    const Z = z * this.zoomN.at(t); px += this.xN.at(t); py += this.yN.at(t);
    const box = A.box, cover = this.o.free ? Z : Math.max(rect.w / box.w, rect.h / box.h, Z);
    if (!this.o.free) px = clamp(px, rect.x + rect.w - (box.x + box.w - A.cx) * cover, rect.x + (A.cx - box.x) * cover); if (!this.o.free) py = clamp(py, rect.y + rect.h - (box.y + box.h - A.cy) * cover, rect.y + (A.cy - box.y) * cover);
    return { rect, rad, z: cover, px, py, tx: px - rect.x - A.cx * cover, ty: py - rect.y - A.cy * cover, dim, face: film.base.faces[k] || film.base.face ? { x: px - (A.f.w / 2) * cover, y: py - (A.f.h / 2) * cover, w: A.f.w * cover, h: A.f.h * cover } : null };
  }
  draw(t) {
    const s = this.at(t), b = this.box.style, open = this.o.open, up = this.o.over || 0, o = open ? { x: 0, y: 0, w: W, h: H } : up ? { x: s.rect.x, y: s.rect.y - up, w: s.rect.w, h: s.rect.h + up } : s.rect, n = (v) => v.toFixed(2) + "px";
    b.left = n(o.x); b.top = n(o.y); b.width = n(o.w); b.height = n(o.h); b.borderRadius = open ? "0" : up ? `0 0 ${n(s.rad)} ${n(s.rad)}` : n(s.rad);
    // A cutout narrower than the frame fades at its sides, so shoulders cropped by the camera never end in a straight line.
    if (this.o.free) { const x0 = s.tx + s.rect.x, soft = x0 > 2 || x0 + film.base.w * s.z < W - 2; if (soft !== this.soft) { this.soft = soft; this.in.style.maskImage = soft ? "linear-gradient(90deg,transparent,#000 7%,#000 93%,transparent)" : "none"; } }
    this.in.style.transform = `translate(${(s.tx + s.rect.x - o.x).toFixed(3)}px,${(s.ty + s.rect.y - o.y).toFixed(3)}px) scale(${s.z.toFixed(5)})`;
  }
}
/** Where the face is on screen, or null when no speaker is showing. The top of the head sits above the face box. */
const hidden = [], covered = (a, b) => hidden.push([a, b]);
const faceAt = (t) => { if (hidden.some(([a, b]) => t >= a && t <= b)) return null; for (const c of cams) { const n = byEl.get(c.box); if ((c.o.cut && !c.o.free) || c.o.quiet || !c.views.length || (n && (!n.on(t) || n.val("o", t) < 0.3))) continue; const s = c.at(t), f = s.face; if (!f) return null; const x = Math.max(f.x, s.rect.x), y = Math.max(f.y, s.rect.y), r = Math.min(f.x + f.w, s.rect.x + s.rect.w), b = Math.min(f.y + f.h, s.rect.y + s.rect.h); if (r > x && b > y) return { x, y, w: r - x, h: b - y, full: f }; } return null; };
/** The top of the hair, measured from the footage when it was read. */
const HAIR = Math.max(0.3, (film.base && film.base.hair) || 0.34) + 0.02, hairTop = (f) => f.y - f.h * HAIR;
/**
 * Free room for words around the face in a view: above the head if there is enough, else below the chin, and on wide
 * video the larger side. `min` is the height (or width, when wide) the words need.
 */
function band(cam, t, o = {}) {
  const f = cam.at(t).face, m = o.min || 250, gap = o.gap ?? 26; if (!f) return { ...SAFE, where: "all" };
  if (WIDE && o.side !== false) { const l = f.x - f.w * 0.45 - SAFE.x, r = SAFE.x + SAFE.w - (f.x + f.w * 1.45); if (Math.max(l, r) >= Math.max(420, m)) return r >= l ? { x: f.x + f.w * 1.45, y: SAFE.y + 60, w: r, h: SAFE.h - 120, where: "right" } : { x: SAFE.x, y: SAFE.y + 60, w: l, h: SAFE.h - 120, where: "left" }; }
  const top = hairTop(f) - gap - SAFE.y; if (top >= m) return { x: SAFE.x, y: SAFE.y, w: SAFE.w, h: top, where: "above" };
  const y = f.y + f.h * 1.12 + gap, x = V ? SAFE.x : SAFE.x, w = V ? 790 : SAFE.w, h = SAFE.y + SAFE.h - y; return h > top ? { x, y, w, h: Math.max(120, h), where: "below" } : { x: SAFE.x, y: SAFE.y, w: SAFE.w, h: Math.max(120, top), where: "above" };
}
/** Hide each jump in the footage inside a small eased move: in, out, in, out. */
function punches(cam, times, z = 1.08, o = {}) { let inn = false; for (const j of times) { inn = !inn; if (o.hard) cam.zoom(j - 1e-3, inn ? z : 1, 1e-3); else cam.zoom(j - 0.16, inn ? z : 1, 0.5, bez(0.45, 0, 0.2, 1)); } }

/* ---------- captions ---------- */
/**
 * Spoken words on screen. mode: "rise" each word comes up as it is said, "swap" the line changes at once, "box" the
 * spoken word sits on the accent colour, "ink" words darken as they are said, "one" a single word at a time.
 * `box` is a rect, or a function (line) => rect. The person's own caption settings are applied here, for every style.
 */
function captions(o) {
  const c = film.look.captions; if (!c.on && !o.always) return [];
  const made = [], base = o.size * (o.fixed ? 1 : c.size), lines = o.mode === "one" ? film.captions.flatMap((l) => l.words.map((w, i) => ({ s: w.s - 0.03, e: Math.min((l.words[i + 1]?.s ?? l.e + 0.03) - 0.03, w.e + 0.45), words: [w], scene: l.scene }))) : film.captions;
  for (const l of lines) {
    if (o.skip && o.skip(l)) continue;
    const big = !o.twice && K.shown && K.shown[film.scenes[l.scene]?.id]; if (big) { const left = l.words.map((w) => w.t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")).filter((w) => !big.has(w)); if (!left.length || (l.words.length > 2 && left.length === 1 && left[0].length < 4)) continue; }
    const a = l.s, b = Math.max(l.e, a + 0.12); let r = typeof o.box === "function" ? o.box(l) : o.box; if (!r) continue;
    if (c.place !== "auto" && !o.fixed) r = movedBox(r, c.place, (a + b) / 2);
    const d = el(o.parent, "div.cap" + (o.cls ? "." + o.cls : ""), { audit: "caption" }), va = o.va || "center"; Object.assign(d.style, { position: "absolute", left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px", justifyContent: o.align === "left" ? "flex-start" : o.align === "right" ? "flex-end" : "center", alignItems: va === "top" ? "flex-start" : va === "bottom" ? "flex-end" : "center" });
    const t = el(d, "div.cap-t"); t.style.textAlign = o.align || "center"; if (c.upper || o.upper) t.style.textTransform = "uppercase";
    const ws = words(t, l.words.map((w) => (o.clean ? { ...w, t: w.t.replace(/[.,;:]+$/, "") } : w))); fit(t, base, r.w, r.h, 24); N(d).show(a, b);
    ws.forEach((w, i) => { const s = Math.max(a, l.words[i].s - 0.03), nx = l.words[i + 1]?.s ?? b;
      if (o.mode === "rise") N(w).from(s, o.d || 0.26, { y: o.y ?? 12, o: 0, blur: o.blur ?? 8 }, "out3");
      else if (o.mode === "pop" || o.mode === "one") N(w).from(s, o.d || 0.16, { s: o.s0 || 0.86, o: 0, y: o.y ?? 8 }, "out3");
      else if (o.mode === "box") { const g = el(w, "i.hot"); N(g).show(s, Math.max(s + 0.08, nx - 0.03)); w.style.position = "relative"; }
      else if (o.mode === "ink") N(w).from(s, 0.22, { o: o.dim ?? 0.28 }, "out2"); });
    if (o.each) o.each(l, d, ws); made.push({ l, d, t, ws, r });
  }
  return made;
}
/** Captions moved by the person: into the top, middle or bottom band, and off the face if they would land on it. */
function movedBox(r, where, t) { const h = Math.min(r.h, 300), bottom = SAFE.y + SAFE.h - h - (V ? 60 : 0), y = where === "top" ? SAFE.y + 10 : where === "bottom" ? bottom : SAFE.y + (SAFE.h - h) / 2, q = { x: V && where === "bottom" ? SAFE.x : r.w < SAFE.w * 0.6 ? SAFE.x + (SAFE.w - r.w) / 2 : r.x, y, w: V && where === "bottom" ? Math.min(r.w, 790) : r.w, h }, f = faceAt(t); if (f && q.y < f.y + f.h && q.y + h > hairTop(f)) q.y = f.y + f.h + h + 30 < SAFE.y + SAFE.h ? f.y + f.h + 30 : Math.max(SAFE.y, hairTop(f) - h - 20); return q; }

/* ---------- running ---------- */
let ready = false;
function render(t) {
  t = clamp(t, 0, END); if (!ready) return;
  for (const d of drives) { const p = clamp((t - d.a) / Math.max(1e-6, d.b - d.a)), key = d.live ? (t < d.a || t > d.b ? "off" + (t < d.a) : t) : p; if (key === d.last) continue; d.last = key; d.fn(d.e(p), clamp(t, d.a, d.b)); }
  for (const c of cams) if (c.views.length || c.like) c.draw(t);
  for (const n of nodes) n.draw(t);
}
/** What is on screen at t, for the checks: every marked piece of text, the face, and what must not happen. */
function audit(t) {
  render(t); const f = faceAt(t), out = [];
  for (const e of document.querySelectorAll("[data-audit]")) {
    if (e.dataset.a && (t < +e.dataset.a || t > +e.dataset.b)) continue;      // still arriving, or already on its way out
    let o = 1, hidden = false; for (let p = e; p && p !== root; p = p.parentElement) { const s = getComputedStyle(p); if (s.display === "none" || s.visibility === "hidden") { hidden = true; break; } o *= Number(s.opacity); } if (hidden || o < 0.4) continue;
    const kids = e.dataset.audit === "caption" || e.dataset.audit === "text" ? [...e.querySelectorAll(".w,.c,.t")].filter((k) => k.offsetWidth && getComputedStyle(k).opacity > 0.4) : [], rs = (kids.length ? kids : [e]).map((k) => k.getBoundingClientRect()).filter((r) => r.width > 1); if (!rs.length) continue;
    const x = Math.min(...rs.map((r) => r.left)), y = Math.min(...rs.map((r) => r.top)), r = Math.max(...rs.map((q) => q.right)), b = Math.max(...rs.map((q) => q.bottom));
    const clip = e.scrollWidth > e.clientWidth + 3 && getComputedStyle(e).overflow !== "visible", behind = e.dataset.behind === "1";
    const face = f && !behind ? Math.max(0, Math.min(r, f.x + f.w * 0.92) - Math.max(x, f.x + f.w * 0.08)) * Math.max(0, Math.min(b, f.y + f.h * 0.98) - Math.max(y, f.y + f.h * 0.1)) / (f.w * f.h) : 0;
    out.push({ kind: e.dataset.audit, text: (e.textContent || "").trim().slice(0, 48), x: Math.round(x), y: Math.round(y), r: Math.round(r), b: Math.round(b), off: x < -2 || y < -2 || r > W + 2 || b > H + 2, unsafe: x < SAFE.x - 22 || y < SAFE.y - 18 || r > SAFE.x + SAFE.w + 22 || b > SAFE.y + SAFE.h + 18, face: +face.toFixed(3), clip });
  }
  return { t, face: f && { x: Math.round(f.x), y: Math.round(f.y), w: Math.round(f.w), h: Math.round(f.h) }, items: out };
}
if (film.base && film.base.light) root.classList.add("light-footage");
const K = (window.K = { film, W, H, END, FPS, V, SQ, WIDE, pick, SAFE, clamp, lerp, rng, bez, spring, E, N, drive, tick, track, el, svg, icon, isLogo, words, split, chars, fit, place, sfx, Cam, shotAt, faceAt, covered, hairTop, band, punches, captions, stage, root, scenes: film.scenes, burnAt: (t) => film.burns.find((b) => Math.abs(b.t - t) < 0.02) });
/** A style calls this once with the function that builds it. */
window.style = (build) => {
  const go = async () => {
    await Promise.all([...document.fonts].map((f) => f.load().catch(() => {}))); await document.fonts.ready;
    const paint = (c) => { const n = parseInt(c.slice(1), 16), l = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); root.style.setProperty("--accent", c); root.style.setProperty("--onaccent", l > 165 ? "#17181c" : "#ffffff"); }; K.paint = paint; paint(film.look.accent); build(K);
    const urls = new Set(); for (const e of document.querySelectorAll("#root *")) if (e.tagName !== "IMG") for (const m of getComputedStyle(e).backgroundImage.matchAll(/url\("?([^")]+)"?\)/g)) if (!m[1].startsWith("data:")) urls.add(m[1]);
    K.pictures = [...[...document.images].filter((i) => i.getAttribute("src")), ...[...urls].map((u) => Object.assign(new Image(), { src: u }))]; await Promise.all(K.pictures.map((i) => i.decode().catch(() => {})));
    for (const n of nodes) n.done(); ready = true; render(window.__t || 0);
  };
  const p = go(); window.__hf = window.__hf || {}; (window.__hf.buildReady = window.__hf.buildReady || {}).film = p;
  window.__film = { ready: p, cues, audit, render, seconds: END }; p.catch((e) => { window.__film.error = String(e && e.stack || e); console.error(e); });
};
window.addEventListener("hf-seek", (e) => { window.__t = e.detail.time; render(e.detail.time); });
})();
