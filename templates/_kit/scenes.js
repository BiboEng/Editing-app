// Helpers most styles share: words timed to the voice, scene changes, the speaker in a room or cut out, and textures.
(function () {
"use strict";
const K = window.K, { film, el, N, E, W, H, V, WIDE, SAFE, sfx, split, fit, pick, Cam, clamp, scenes, rng } = K;
const flat = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Words already on screen as big type, by scene. Captions leave these out, so nothing is written twice. */
K.shown = {};
/** When each word of a line is said in this scene. Words that are not found follow the one before. */
K.saidAt = (txt, s, t0) => { const list = film.words.slice(s.words[0], s.words[1] + 1); let from = 0, last = t0 - 0.1; return split(txt).map((w) => { let k = -1; for (let i = from; i < list.length; i++) if (flat(list[i].text) === flat(w)) { k = i; break; } if (k >= 0) { from = k + 1; last = Math.max(last, list[k].s - 0.02); } else last += 0.1; return clamp(last, s.s, Math.max(s.s, s.e - 0.45)); }); };

/** Where the letters really are inside a line, as fractions of the font size: top of the capitals and the baseline. */
K.inkOf = (e) => { const s = getComputedStyle(e), c = (K.canvas ||= document.createElement("canvas").getContext("2d")); c.font = `${s.fontStyle} ${s.fontWeight} 200px ${s.fontFamily}`; const m = c.measureText(s.textTransform === "uppercase" ? e.textContent.toUpperCase() : e.textContent), lh = s.lineHeight === "normal" ? (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) / 200 : parseFloat(s.lineHeight) / parseFloat(s.fontSize), base = lh / 2 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 400; return { top: base - m.actualBoundingBoxAscent / 200, base, h: m.actualBoundingBoxAscent / 200, low: m.actualBoundingBoxDescent / 200 }; };

/** Ways a word can arrive. */
K.enter = {
  rise: (n, t) => N(n).from(t, 0.42, { y: 40, o: 0, s: 0.94 }, "land"), blur: (n, t) => N(n).from(t, 0.24, { y: 9, o: 0, blur: 12 }, "out3"), soft: (n, t) => N(n).from(t, 0.42, { o: 0, blur: 26, s: 0.95 }, "out3"), drop: (n, t) => N(n).from(t, 0.5, { y: -36, o: 0 }, "pop"),
  slam: (n, t) => N(n).from(t, 0.34, { s: 1.6, o: 0, blur: 14 }, "out4"), left: (n, t) => N(n).from(t, 0.6, { x: -150, o: 0 }, "land"), right: (n, t) => N(n).from(t, 0.6, { x: 150, o: 0 }, "land"), pop: (n, t) => N(n).from(t, 0.4, { s: 0.3, o: 0 }, "pop"), cut: (n, t) => N(n).from(t, 0.01, { o: 0 }), fade: (n, t) => N(n).from(t, 0.3, { o: 0 }, "out2"),
};

/**
 * A small line over a big one, each word on its own moment. o: rect, lead {cls,size,in}, key {cls,size,in,letters}, align,
 * va (top, center, bottom), gap, out (when it leaves), leave(node, t), order ("key" first puts the big line on top), pre (shown this long before).
 */
K.lockup = (parent, s, o) => {
  const r = o.rect, box = el(parent, "div.lockup" + (o.cls ? "." + o.cls : ""), { at: { x: r.x, y: r.y, w: r.w }, audit: o.audit === false ? undefined : "text" }), al = o.align || "center", out = o.out ?? s.e, made = {}; box.style.textAlign = al; if (o.behind) box.dataset.behind = "1"; if (o.audit === false) delete box.dataset.audit;
  const line = (txt, f, t0, name) => {
    if (!txt || !f) return; if (s.id) { const q = (K.shown[s.id] ||= new Set()); split(txt).forEach((w) => q.add(flat(w))); } const d = el(box, "div." + (f.cls || name)); d.style.marginBottom = (f.gap ?? o.gap ?? f.size * 0.06) + "px"; const show = f.lower ? txt.toLowerCase() : f.upper ? txt.toUpperCase() : txt, times = K.saidAt(txt, s, t0); let es;
    if (f.whole) { es = K.words(d, split(show)); d.style.width = "fit-content"; if (al === "center") d.style.margin = "0 auto"; } else if (f.letters) { const cs = K.chars(d, show), ws = [...d.querySelectorAll(".cw")]; let i = 0; ws.forEach((w, k) => { const n = w.children.length; [...w.children].forEach((c, q) => (f.in || K.enter.blur)(c, times[k] + q * (f.each ?? Math.min(0.05, 0.42 / n)), i++)); }); es = cs; } else { es = K.words(d, split(show)); es.forEach((w, i) => (f.in || K.enter.rise)(w, times[i], i)); }
    fit(d, f.size, r.w, f.lines ? f.size * 1.3 * f.lines : 1e6, f.min || 40); if (f.whole) f.whole(d, times[0]); if (f.sound !== false && name === "key") sfx(times[0] + 0.02, f.sound || "pop-1", f.v ?? 0.26); made[name] = { el: d, es, times };
  };
  const L = () => line(s.lead, o.lead, s.leadAt, "lead"), Q = () => line(s.key, o.key, s.keyAt, "key"); if (o.order === "key") { Q(); L(); } else { L(); Q(); }
  const h = box.offsetHeight, z = Math.min(1, r.h / Math.max(1, h)), va = o.va || "center"; box.style.transformOrigin = al === "left" ? "0 0" : al === "right" ? "100% 0" : "50% 0"; box.style.top = r.y + (r.h - h * z) * (va === "top" ? 0 : va === "bottom" ? 1 : 0.5) + "px";
  box.style.transform = `scale(${z})`; box.dataset.a = s.s + 0.3; box.dataset.b = Math.min(s.e, out) - 0.2;
  const n = N(box).set({ s: z }).show(s.s - (o.pre || 0), s.e + (o.keep || 0)); if (o.leave) o.leave(n, out); else n.to(out - 0.16, 0.16, { o: 0, y: -16 }, "in2"); return { box, n, z, h: h * z, top: parseFloat(box.style.top), ...made };
};

/** The spoken words of a scene as large type, a few at a time, each on its moment. Returns the groups. */
K.say = (parent, s, o) => {
  const ws = film.words.slice(s.words[0], s.words[1] + 1), groups = [], kw = s.key ? split(s.key).map(flat) : [], per = o.per || 9, r = o.rect; let cur = [];
  ws.forEach((w) => { const p = cur.at(-1); if (p && (cur.length >= per || (w.s - p.e > 0.55 && cur.length > 2) || (/[.?!]$/.test(p.text) && cur.length > 1))) { groups.push(cur); cur = []; } cur.push(w); }); if (cur.length) { if (groups.length && cur.length < 3 && !/[.?!]$/.test(groups.at(-1).at(-1).text)) groups.at(-1).push(...cur); else groups.push(cur); }
  const q = (K.shown[s.id] ||= new Set()); ws.forEach((w) => q.add(flat(w.text)));
  return groups.map((g, k) => {
    const a = k ? g[0].s - 0.04 : s.s, z = groups[k + 1] ? groups[k + 1][0].s - 0.05 : s.e + (o.keep || 0), d = el(parent, "div.say" + (o.cls ? "." + o.cls : ""), { at: { x: r.x, y: r.y, w: r.w }, audit: "caption" }); d.style.textAlign = o.align || "center";
    const es = K.words(d, g.map((w) => ({ t: w.text.replace(/[,;:]$/, "").replace(/\.$/, ""), key: kw.length ? kw.includes(flat(w.text)) : w.key }))); fit(d, o.size * film.look.captions.size, r.w, r.h, o.min || 40);
    const h = d.offsetHeight; d.style.top = r.y + (r.h - h) * (o.va === "top" ? 0 : o.va === "bottom" ? 1 : 0.5) + "px"; const n = N(d).show(a, z); if (o.leave !== false) n.to(z - 0.14, 0.14, { o: 0 }); es.forEach((e, i) => (o.in || K.enter.blur)(e, Math.max(a, g[i].s - 0.04), i)); return { d, es, words: g, a, z, h };
  });
};

/** One full-size layer per scene. how(s, i) names the change into it: cut, fade, zoom, left, up, down. Burns are always cuts. */
K.layers = (o = {}) => {
  const how = (s, i) => (!i ? "cut" : s.change === "burn" ? "cut" : o.how ? o.how(s, i) : "zoom"), D = { cut: 0, fade: 0.28, zoom: 0.5, left: 0.56, right: 0.56, up: 0.56, down: 0.56, ...(o.d || {}) }, kinds = scenes.map(how), half = (i) => (D[kinds[i]] || 0) / 2;
  const ls = scenes.map((s, i) => { const d = el(o.parent, "div.sc" + (o.cls ? "." + (typeof o.cls === "function" ? o.cls(s, i) : o.cls) : "")); d.style.zIndex = String((o.z || 0) + i); N(d).show(i ? s.s - half(i) : 0, s.e + (i < scenes.length - 1 ? half(i + 1) : 1)); return d; });
  scenes.forEach((s, i) => { if (i) K.change(ls[i - 1], ls[i], s.s, kinds[i], D[kinds[i]]); if (i && kinds[i] !== "cut" && !o.quiet) sfx(s.s, kinds[i] === "fade" ? "swish-2" : "whoosh_soft", kinds[i] === "fade" ? 0.12 : 0.26); }); film.burns.forEach((b) => sfx(b.t, "whoosh-1", 0.36));
  return ls;
};
/** Move from one full-size layer to the next. Both travel the same way, fastest at the seam. */
K.change = (a, b, t, kind, d = 0.5) => {
  const A = N(a), B = N(b), t0 = t - d / 2, c = "glide"; if (kind === "cut") return; if (kind === "fade") { B.from(t0, d, { o: 0 }, "io2"); return; }
  if (kind === "zoom") { A.to(t0, d * 0.62, { s: 1.16, blur: 16 }, "in2").to(t0 + d * 0.38, d * 0.3, { o: 0 }, "io2"); B.from(t0 + d * 0.3, d * 0.3, { o: 0 }, "io2").from(t0 + d * 0.3, d + 0.2, { s: 1.1, blur: 14 }, "out3"); return; }
  const m = { left: ["x", -W, W, "bx"], right: ["x", W, -W, "bx"], up: ["y", -H, H, "by"], down: ["y", H, -H, "by"] }[kind]; if (!m) return; const [ax, from, to, bl] = m;
  A.to(t0, d, { [ax]: from }, c); B.from(t0, d, { [ax]: to }, c); for (const n of [A, B]) n.to(t0 + d * 0.12, d * 0.3, { [bl]: 40 }, "in2").to(t0 + d * 0.46, d * 0.44, { [bl]: 0 }, "out3");
};

/**
 * The speaker, with room for words above the head. In a "room" the real picture fills the frame. When the clip has no space
 * above the head and there is a cutout, the "studio" puts them lower, in front of a soft copy of their own room.
 */
K.speaker = (o = {}) => {
  const need = o.need ?? pick(330, 220, 0), view = { rect: { x: 0, y: 0, w: W, h: H }, face: pick([0.5, 0.56], [0.5, 0.62], [0.5, 0.46]), size: pick(0.19, 0.27, 0.34), max: 1.3, ...(o.view || {}) }, low = { ...view, face: o.low || pick([0.5, 0.64], [0.5, 0.66], view.face), size: o.lowSize || pick(0.18, 0.25, 0.32) };
  const probe = new Cam({ quiet: true, parent: el(null, "i"), layer: "none" }).view(0, view), f = probe.at(film.seconds / 2).face, gap = f ? K.hairTop(f) - SAFE.y : 1e9, can = !!film.cut && !!document.querySelector(".layer-cut"), studio = o.studio ?? (can && gap < need); K.dropCam(probe);
  const back = el(o.parent, "div.fill.spk-back"), mid = el(o.parent, "div.fill.spk-mid"), front = el(o.parent, "div.fill.spk-front"); let cam, cut = null;
  if (studio) { const l = document.getElementById("L-room") || document.getElementById("L-soft"); if (l && !o.noRoom) { back.appendChild(l); el(back, "div.fill.spk-dim"); } cam = new Cam({ cut: true, free: true, open: true, parent: front, cls: "person" }).view(0, low); cut = cam; }
  else {
    // No cutout and no space above the head: the picture starts lower and melts into a soft, darker copy of the room.
    const roof = gap < need && !can && need > 0; let v = view;
    if (roof) { const top = Math.round(Math.min(H * 0.42, SAFE.y + need - Math.min(0, f ? f.h * 0.05 : 0))); v = { ...view, rect: { x: 0, y: top, w: W, h: H - top }, face: [view.face[0], o.roofAt ?? 0.42], size: 0.3, max: 1.25 }; const l = document.getElementById("L-soft"); if (l) back.appendChild(l); back.classList.add("roofed"); el(back, "div.fill.spk-dim"); }
    cam = new Cam({ parent: back }).view(0, v); if (roof) { cam.box.style.maskImage = "linear-gradient(180deg,transparent,rgba(0,0,0,.14) 60px,rgba(0,0,0,.42) 150px,rgba(0,0,0,.76) 270px,#000 400px)"; cam.roof = true; } if (can) cut = new Cam({ cut: true, like: cam, parent: front, open: false, cls: "person" }); if (roof) return { cam, cut, studio, back, mid, front, view: v, gap: need, roof };
  }
  return { cam, cut, studio, back, mid, front, view: studio ? low : view, gap };
};
K.dropCam = (c) => { c.views.length = 0; c.box.remove(); };

/** Fine grain: four still tiles, changed six times a second. Costs almost nothing to draw. */
K.grain = (o = 0.07, z = 55) => { const r = rng(7), tiles = Array.from({ length: 3 }, () => { const c = document.createElement("canvas"); c.width = c.height = 220; const g = c.getContext("2d"), d = g.createImageData(220, 220); for (let i = 0; i < d.data.length; i += 4) { const v = (r() * 255) | 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); return c.toDataURL(); }); const e = el(null, "div.fill"); Object.assign(e.style, { zIndex: z, opacity: o, backgroundImage: `url(${tiles[0]})`, mixBlendMode: "overlay" }); K.tick((t) => { const k = Math.floor(t * 6), p = `${(k * 73) % 220}px ${(k * 131) % 220}px`; if (e.style.backgroundPosition !== p) e.style.backgroundPosition = p; }); };
K.shade = (parent, css, a = 0, b = 1e9, o = {}) => { const e = el(parent, "div.fill"); e.style.background = css; const n = N(e).show(a, b); if (!o.hard) { if (a > 0.05) n.from(a, 0.35, { o: 0 }, "io2"); if (b < 1e8) n.to(b - 0.3, 0.3, { o: 0 }, "io2"); } return e; };
/** A word or two standing in for a graphic when a scene has none. */
K.orWord = (s) => (s.graphic ? s : { ...s, graphic: s.key ? { type: "word", text: s.key, t: s.keyAt } : null });
/** The real room again, cropped to a small picture: for polaroids, players and corner cameras. */
K.isSpeech = film.shots.some((s) => s.asset !== "script");
})();
