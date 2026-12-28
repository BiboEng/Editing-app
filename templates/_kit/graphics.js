// Graphic blocks: one small picture per idea, built from the plan's `graphic`. A style can restyle them in CSS, change
// how pieces arrive with `enter`, or replace a block by adding its own function to K.G.
(function () {
"use strict";
const K = window.K, { el, svg, icon, N, E, drive, sfx, clamp, lerp, fit, place, film, words, split } = K;
const G = (K.G = {});
const rise = (n, t, i = 0) => N(n).from(t, 0.52, { y: 46, o: 0 }, "land");
const fmt = (v, d) => { const [a, b] = Math.abs(v).toFixed(d).split("."); return (v < 0 ? "-" : "") + a.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (b ? "." + b : ""); };
const decimals = (v) => (Number.isInteger(v) ? 0 : Math.min(2, (String(v).split(".")[1] || "").length));
K.count = (e, from, to, a, b) => { const d = decimals(to); e.textContent = fmt(to, d); const w = e.offsetWidth; if (w) { e.style.display = "inline-block"; e.style.minWidth = w + "px"; } drive(a, b, (p) => { e.textContent = fmt(p >= 1 ? to : from + (to - from) * p, p >= 1 ? d : Math.min(d, 1)); }, "out4"); };
/** A check mark that draws itself. */
K.check = (parent, t, color = "var(--good)", size = 56) => { const s = svg(parent, size, size, `<path d="M15 29 L25 39 L42 19" stroke="${color}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1"/>`, { box: "0 0 56 56" }); N(s.firstElementChild).set({ dash: 0 }).from(t, 0.26, { dash: 1 }, "out2"); return s; };
/** A line that draws itself between two points. */
K.wire = (parent, d, t, dur = 0.4, o = {}) => { const s = svg(parent, K.W, K.H, `<path d="${d}" stroke="${o.color || "var(--accent)"}" stroke-width="${o.w || 5}" stroke-linecap="round" pathLength="1" stroke-dasharray="1"/>`, { cls: "wire" }); Object.assign(s.style, { position: "absolute", left: 0, top: 0 }); N(s.firstElementChild).set({ dash: 0 }).from(t, dur, { dash: 1 }, "io2"); return s; };

/** A piece is there from the start as an empty card, and its words arrive when they are said. So no scene opens on nothing. */
const ghost = (card, body, t, o, i, w) => { if (o.solid || t - o.start < 0.5) return o.enter(card, Math.min(t, Math.max(t, o.start)), i); o.enter(card, o.start + 0.06 + i * 0.09, i); const b = el(card, "i.g-sk"); b.style.width = w + "%"; if (card.parentNode.classList.contains("row")) b.style.left = (100 - w) / 2 + "%"; N(b).show(o.start, t + 0.12).to(t - 0.06, 0.16, { o: 0 }); N(body).from(t, 0.34, { o: 0, x: 18 }, "land"); };
G.list = (h, g, o) => {
  if (g.title) o.enter(el(h, "div.g-title", g.title), g.t, 0);
  const rows = el(h, "div.g-rows");
  g.items.forEach((it, i) => { const r = el(rows, "div.g-row"), m = el(r, "div.g-mark"); if (it.icon) { m.style.border = "0"; icon(m, it.icon, 46, { color: K.isLogo(it.icon) ? undefined : "var(--accent)" }); } else K.check(m, it.t + 0.28); const x = el(r, "div.g-tx", it.text); if (it.icon) N(m).from(it.t, 0.3, { s: 0.4, o: 0 }, "pop"); ghost(r, x, it.t, o, i, 46 + ((i * 17) % 26)); o.sound(it.t + 0.05, "pop-1", 0.26); if (!it.icon) o.sound(it.t + 0.36, "tick-1", 0.2); });
};
G.number = (h, g, o) => {
  h.style.width = "max-content"; h.style.maxWidth = o.wide + "px"; const n = el(h, "div.g-num"); if (g.prefix) el(n, "small", g.prefix); const v = el(n, "span", "0"); if (g.suffix) el(n, "small", (/^[%xX+KkMmBb]/.test(g.suffix) ? "" : " ") + g.suffix);
  const land = Math.min(g.t + 0.75, o.end - 0.35), from = g.from ?? (Math.abs(g.value) >= 1000 ? Math.round(g.value * 0.6) : 0); K.count(v, from, g.value, g.t, Math.max(g.t + 0.3, land));
  o.enter(n, g.t - 0.05, 0); const l = el(h, "div.g-label", g.label); o.enter(l, g.t + 0.16, 1); fit(n, 230, o.wide, 1e6, 90); fit(l, 44, Math.max(n.offsetWidth, 520), 160, 28); for (let k = 0; k < 5; k++) o.sound(g.t + 0.06 + k * 0.1, k % 2 ? "tick-2" : "tick-1", 0.13); o.sound(land, "ding-1", 0.22);
};
G.chart = (h, g, o) => {
  const c = el(h, "div.g-card.g-chart"); if (g.title) el(c, "div.g-title", g.title); const cw = h.offsetWidth - 80, ch = Math.round(cw * 0.5), vs = g.points.map((p) => p.value), hi = Math.max(...vs, 0), lo = Math.min(...vs, 0), Y = (v) => ch - 54 - ((v - lo) / Math.max(1e-9, hi - lo)) * (ch - 100), n = vs.length, esc = (s) => String(s).replace(/[&<>"]/g, (q) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[q]);
  let inner = `<path d="M0 ${ch - 53} H${cw}" stroke="var(--line)" stroke-width="3"/>`;
  if (g.shape === "bars") { const bw = Math.min(120, (cw / n) * 0.56); g.points.forEach((p, i) => { const x = (cw * (i + 0.5)) / n; inner += `<rect class="bar" x="${x - bw / 2}" y="${Y(p.value)}" width="${bw}" height="${Math.max(4, Y(lo) - Y(p.value))}" rx="12" fill="${p.value === hi ? "var(--accent)" : "color-mix(in srgb,var(--accent) 32%,var(--line))"}" style="transform-origin:${x}px ${Y(lo)}px"/><text class="lab" x="${x}" y="${ch - 12}" text-anchor="middle">${esc(p.label)}</text>`; }); }
  else { const X = (i) => 26 + ((cw - 52) * i) / Math.max(1, n - 1), d = g.points.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(p.value).toFixed(1)}`).join(" "); inner += `<path class="ln" d="${d}" stroke="var(--accent)" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1"/>` + g.points.map((p, i) => `<circle class="pt" cx="${X(i)}" cy="${Y(p.value)}" r="${i === n - 1 ? 15 : 9}" fill="var(--accent)" style="transform-origin:${X(i)}px ${Y(p.value)}px"/><text class="lab" x="${clamp(X(i), 30, cw - 30)}" y="${ch - 12}" text-anchor="${i === 0 ? "start" : i === n - 1 ? "end" : "middle"}">${esc(p.label)}</text>`).join(""); }
  const s = svg(c, cw, ch, inner); o.enter(c, Math.min(g.t, o.start + 0.1), 0);
  s.querySelectorAll(".bar").forEach((b, i) => { N(b).from(g.t + i * 0.11, 0.6, { sy: 0 }, "land"); o.sound(g.t + i * 0.11 + 0.08, "tick-2", 0.18); });
  const ln = s.querySelector(".ln"); if (ln) { N(ln).set({ dash: 0 }).from(g.t, 0.9, { dash: 1 }, "io2"); s.querySelectorAll(".pt").forEach((p, i) => N(p).from(g.t + (0.9 * i) / Math.max(1, n - 1), 0.3, { s: 0 }, "back")); o.sound(g.t + 0.2, "swish-1", 0.18); o.sound(g.t + 0.92, "ding-1", 0.18); }
};
G.compare = (h, g, o) => {
  const b = el(h, "div.g-two"); if (o.rect.w < o.rect.h * 0.75) b.style.gridTemplateColumns = "1fr";
  [g.left, g.right].forEach((s, i) => { const c = el(b, "div.g-card.g-side" + (i ? ".on" : "")); el(c, "h4", s.title); s.lines.forEach((l) => el(c, "p", l)); o.enter(c, s.t, i); o.sound(s.t + 0.05, i ? "pop-2" : "pop-1", 0.28); });
};
G.chat = (h, g, o) => {
  const c = el(h, "div.g-chat"); if (g.name) o.enter(el(c, "div.who", g.name), g.t, 0);
  g.messages.forEach((m, i) => { const b = el(c, "div.g-b." + m.side, m.text); b.style.transformOrigin = m.side === "left" ? "0 100%" : "100% 100%"; N(b).from(m.t, 0.4, { s: 0.7, o: 0, y: 24 }, "pop"); o.sound(m.t + 0.03, m.side === "left" ? "pop-2" : "pop-1", 0.28); });
};
G.window = (h, g, o) => {
  const w = el(h, "div.g-card.g-win." + g.app), bar = el(w, "div.g-bar"); for (let i = 0; i < 3; i++) el(bar, "i"); el(bar, "b", g.title); const body = el(w, "div.g-body"); o.enter(w, Math.min(g.t + 0.05, g.lines[0].t - 0.2 > g.t ? g.t + 0.05 : g.t), 0); o.sound(g.t + 0.08, "pop-2", 0.24);
  g.lines.forEach((l) => { const r = el(body, "div.g-ln"); if (g.app === "terminal") el(r, "span", ">").style.color = "var(--accent)"; else if (l.icon) icon(r, l.icon, 44, { color: K.isLogo(l.icon) ? undefined : "var(--accent)" }); else el(r, "span").style.cssText = "flex:none;width:14px;height:14px;border-radius:50%;background:var(--accent)"; const tx = el(r, "span.t"), cs = K.chars(tx, l.text), d = Math.min(0.5, cs.length * 0.018); cs.forEach((c, k) => N(c).from(l.t + (d * k) / cs.length, 0.01, { o: 0 })); N(r).from(l.t - 0.05, 0.05, { o: 0 }); for (let k = 0; k < 3; k++) o.sound(l.t + k * 0.09, "tick-3", 0.12); });
  if (g.button) { const b = el(body, "div.g-btn", g.button), t = Math.min(o.end - 0.5, g.lines.at(-1).t + 0.7); N(b).from(g.t + 0.25, 0.4, { o: 0, y: 20 }, "land").to(t, 0.09, { s: 0.94 }, "out2").to(t + 0.09, 0.22, { s: 1 }, "back"); o.sound(t, "tick-2", 0.4); }
};
G.phone = (h, g, o) => {
  const c = el(h, "div.g-notes"); g.notes.forEach((n, i) => { const b = el(c, "div.g-note"), t = el(b, "div.tile"); if (n.icon && K.isLogo(n.icon)) { t.style.background = "var(--card)"; t.style.boxShadow = "inset 0 0 0 2px var(--line)"; } icon(t, n.icon || "bell", 46, { color: n.icon && K.isLogo(n.icon) ? undefined : "var(--onaccent)" }); const x = el(b, "div"); el(x, "em", n.app); el(x, "strong", n.title); if (n.text) el(x, "span.tx", n.text); N(b).from(n.t, 0.5, { y: -70, o: 0, s: 0.92 }, "soft"); o.sound(n.t + 0.04, "ding-2", 0.2); });
};
G.steps = (h, g, o) => {
  const row = o.rect.w > o.rect.h * 2.1 && g.items.length <= 4, c = el(h, "div.g-steps." + (row ? "row" : "col")); if (row) { h.style.width = "max-content"; }
  const bs = g.items.map((it, i) => { const s = el(c, "div.g-step"), d = el(s, "div.g-dot"); if (it.icon) icon(d, it.icon, 46, { color: K.isLogo(it.icon) ? undefined : "var(--accent)" }); else el(d, "span", String(i + 1)).style.display = "inline-block"; const x = el(s, "div", it.text); N(d.firstElementChild || d).from(it.t, 0.3, { s: 0.4, o: 0 }, "pop"); ghost(s, x, it.t, o, i, row ? 64 : 48 + ((i * 13) % 20)); o.sound(it.t + 0.05, "pop-1", 0.26); return s; });
  bs.slice(1).forEach((b, i) => { const a = bs[i], x1 = row ? a.offsetLeft + a.offsetWidth : a.offsetLeft + 70, y1 = row ? a.offsetTop + a.offsetHeight / 2 : a.offsetTop + a.offsetHeight, x2 = row ? b.offsetLeft : x1, y2 = row ? y1 : b.offsetTop; const s = svg(c, 10, 10, `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="var(--accent)" stroke-width="6" stroke-linecap="round" pathLength="1" stroke-dasharray="1"/>`); Object.assign(s.style, { position: "absolute", left: 0, top: 0 }); N(s.firstElementChild).set({ dash: 0 }).from(g.items[i + 1].t - 0.12, 0.26, { dash: 1 }, "out2"); });
};
G.icons = (h, g, o) => {
  const c = el(h, "div.g-tiles"), n = g.items.length; if (n <= 3) { h.style.width = "max-content"; c.style.flexWrap = "nowrap"; } else if (n === 4) h.style.width = "560px"; if (n <= 2) c.style.gap = "60px"; g.items.forEach((it, i) => { const t = el(c, "div.g-tile"), q = el(t, "div.sq"); icon(q, it.icon || "dot", 92); el(t, "p", it.text); N(t).from(it.t, 0.5, { s: 0.4, o: 0, y: 30 }, "pop"); o.sound(it.t + 0.04, i % 2 ? "pop-2" : "pop-1", 0.3); });
};
G.quote = (h, g, o) => { const c = el(h, "div.g-card.g-quote"), q = el(c, "div.q"); const ws = words(q, split(g.text)), d = clamp(o.end - g.t - 0.6, 0.3, 1.6); ws.forEach((w, i) => N(w).from(g.t + 0.1 + (d * i) / ws.length, 0.24, { o: 0, y: 14 }, "out3")); if (g.by) el(c, "div.by", g.by); o.enter(c, Math.min(g.t, o.start + 0.1), 0); o.sound(g.t + 0.05, "pop-2", 0.24); };
G.clip = (h, g, o) => { const c = el(h, "div.g-card.g-clip"), L = document.getElementById("L-" + o.scene.id), m = film.clips[o.scene.id]; if (!L || !m) { c.style.display = "none"; return; } const w = h.offsetWidth, r = m.h / m.w; c.style.height = Math.round(Math.min(w * r, (w * o.rect.h) / o.rect.w)) + "px"; L.className = "fillvid"; c.appendChild(L); o.enter(c, o.start, 0); o.sound(o.start + 0.1, "swish-1", 0.18); if (g.caption) { const p = el(h, "div.g-label", g.caption); o.enter(p, o.start + 0.3, 1); } };
G.word = (h, g, o) => { const w = el(h, "div.g-word", g.text); fit(w, 210, h.offsetWidth, 1e6, 60); N(w).from(g.t, 0.42, { s: 0.7, o: 0, blur: 10 }, "land"); o.sound(g.t + 0.02, "thump", 0.3); };

/**
 * Build a graphic into a rect. Options: enter(el, t, i) how pieces arrive, quiet (no sounds), max (largest scale),
 * width (the width it is laid out at before it is scaled to fit), out (when it leaves), leave(node, t).
 */
/** Lay a block out at the width that makes its words largest in the space there is. A narrow block can be scaled up more. */
const SNUG = new Set(["list", "compare", "window", "chat", "phone", "quote"]);
const snug = (h, type, rect, max) => {
  const w0 = h.offsetWidth, two = h.querySelector(".g-two"), cols = two && two.style.gridTemplateColumns; let best = { z: 0 };
  for (const [k, stack] of [[1, false], [0.86, false], [0.74, false], [0.64, false], ...(two ? [[0.78, true], [0.64, true], [0.54, true]] : [])]) {
    const w = Math.round(Math.max(440, w0 * k)); h.style.width = w + "px"; if (two) two.style.gridTemplateColumns = stack ? "1fr" : cols;
    const z = h.scrollWidth > w + 2 ? 0 : Math.min(max, rect.w / w, (rect.h * 0.94) / h.offsetHeight); if (z > best.z * 1.04) best = { z, w, stack };
  }
  h.style.width = best.w + "px"; if (two) two.style.gridTemplateColumns = best.stack ? "1fr" : cols;
};
K.graphic = (parent, sc, rect, o = {}) => {
  const g = sc.graphic; if (!g || !G[g.type]) return null;
  const outer = el(parent, "div.g-hold"); Object.assign(outer.style, { position: "absolute", inset: 0, ...(parent ? {} : { zIndex: 12 }) });   // on the stage itself: in front of the speaker
  const h = el(outer, "div.g.gt-" + g.type, { audit: o.audit === false ? undefined : "graphic" }); if (o.audit === false) delete h.dataset.audit;
  h.style.width = Math.round(clamp(o.width || rect.w, 460, 1000)) + "px";
  G[g.type](h, g, { enter: o.enter || rise, sound: o.quiet ? () => {} : (t, n, v) => sfx(t, n, v * (o.vol ?? 1)), rect, wide: Math.round(clamp(o.width || rect.w, 460, 1000)), start: sc.s, end: o.out ?? sc.e, scene: sc });
  const own = film.scenes.find((x) => x.id === sc.id) || sc; if (["quote", "word", "chat"].includes(g.type) && K.shown) { const q = (K.shown[own.id] ||= new Set()); (g.text || g.messages.map((m) => m.text).join(" ")).split(/\s+/).forEach((w) => q.add(w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""))); } h.dataset.a = own.s + Math.min(0.5, (own.e - own.s) * 0.4); h.dataset.b = own.e - 0.3;
  const top = (o.max ?? 1.2) * ({ icons: 1.35, number: 1.25, word: 1.2, compare: 1.4, list: 1.25, window: 1.25, phone: 1.2, chat: 1.2, quote: 1.2 }[g.type] || 1); if (SNUG.has(g.type)) snug(h, g.type, rect, top);
  const box = place(h, rect, { max: top, ax: o.ax, ay: o.ay }), n = N(outer), out = o.out ?? sc.e;
  n.show(sc.s, sc.e + (o.keep || 0)); if (o.leave) o.leave(n, out); else n.to(out - 0.22, 0.22, { o: 0, y: -18 }, "in2");
  return { el: h, outer, box };
};
})();
