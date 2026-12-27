// Stacked words. The whole frame, words included, is always scaling a little from the middle.
style((K) => {
  const { film, el, N, E, pick, W, H, V, WIDE, scenes, SAFE } = K, world = el(null, "div.fill"), sp = K.speaker({ parent: world, need: pick(300, 200, 0), view: { face: pick([0.5, 0.52], [0.5, 0.6], [0.36, 0.46]), size: pick(0.2, 0.28, 0.38) } });
  world.style.transformOrigin = "50% 50%"; const R = K.band(sp.cam, film.seconds / 2, { min: pick(260, 170, 600) }), up = R.where === "above", text = el(up && !WIDE ? sp.mid : world, "div.fill"); if (!up || WIDE) text.style.zIndex = 9;
  K.shade(sp.back, up ? "linear-gradient(180deg,rgba(0,0,0,.42),rgba(0,0,0,.18) 34%,transparent 54%)" : R.where === "below" ? "linear-gradient(0deg,rgba(0,0,0,.66),transparent 58%)" : `linear-gradient(${R.where === "right" ? 270 : 90}deg,rgba(0,0,0,.55),transparent 62%)`, 0, 1e9, { hard: true });
  const w = N(world); let last = 0; scenes.forEach((s, i) => { const d = s.e - s.s, mv = !i ? "pull" : s.kind === "hero" ? "punch" : i === scenes.length - 1 ? "push" : "drift"; if (mv === "pull") w.to(0, 0.001, { s: 1.3 }).to(0.01, Math.min(2.8, d), { s: 1 }, K.bez(0.113, 0.508, 0, 1)); else if (mv === "punch") w.to(s.s, 0.001, { s: 1.01 }).to(Math.max(s.s + 0.01, s.keyAt - 0.45), Math.min(2.6, s.e - s.keyAt + 0.4), { s: 1.17 }, K.bez(0.317, 0.038, 0, 1)); else if (mv === "push") w.to(s.s, 0.001, { s: 1 }).to(s.s + Math.min(0.6, d * 0.2), Math.max(0.6, Math.min(2.7, d * 0.7)), { s: 1.13 }, K.bez(0.331, 0.06, 0.086, 1)); else w.to(s.s, 0.001, { s: 1 }).to(s.s + 0.01, d - 0.02, { s: 1 + 0.012 * d }, "lin"); last = i; }); void last;
  // a short defocus hides each change of shot
  scenes.slice(1).forEach((s) => N(sp.back).to(s.s - 0.16, 0.16, { blur: 9 }, "in2").to(s.s, 0.36, { blur: 0 }, "out3")); N(sp.back).set({ blur: 0 });
  const sz = film.look.captions.size, one = pick(112, 92, 118) * sz, big = pick(138, 112, 148) * sz;
  for (const s of scenes) {
    if (s.kind !== "stack") continue; const ws = film.words.slice(s.words[0], s.words[1] + 1), groups = []; let cur = [];
    const maxLines = up || !V ? (R.h > 420 ? 4 : 3) : 4, per = Math.max(2, Math.ceil(ws.length / maxLines)); ws.forEach((q, k) => { cur.push(q); if (cur.length >= per || cur.map((x) => x.text).join(" ").length > 15 || (/[.,?!;:]$/.test(q.text) && cur.length > 1) || k === ws.length - 1) { groups.push(cur); cur = []; } });
    // more lines than fit: the pile starts again
    for (let a = 0; a < groups.length; a += maxLines) {
      const g = groups.slice(a, a + maxLines), t0 = g[0][0].s, t1 = groups[a + maxLines] ? groups[a + maxLines][0].s - 0.04 : s.e, lead = 0.84, zoomed = s === scenes.at(-1) ? 1.13 : 1 + 0.012 * (s.e - s.s), els = g.map((q) => { const d = el(text, "div.st", { audit: "text" }), txt = q.map((x) => x.text.replace(/[,;:]$/, "")); d.dataset.t = txt.join(" "); K.words(d, txt); return d; });
      let size = big; els.forEach((d) => { d.style.width = "max-content"; d.style.fontSize = size + "px"; }); const wide = Math.max(...els.map((d) => d.offsetWidth)); size = Math.min(size, (size * R.w * 0.95) / zoomed / wide, R.h / (lead * (els.length - 1) + 1)); const tall = size * (lead * (els.length - 1) + 1), y0 = up && !WIDE ? R.y + R.h - tall + size * 0.12 : R.y + Math.max(0, (R.h - tall) / 2);
      els.forEach((d, k) => { d.style.fontSize = size + "px"; d.style.left = (WIDE ? R.x + R.w * 0.03 : R.x + (R.w - d.offsetWidth) / 2) + "px"; d.style.top = y0 + k * size * lead + "px"; d.style.zIndex = k + 1; const t = g[k][0].s - 0.03; N(d).show(t, t1).from(t, Math.min(1.8, Math.max(0.5, t1 - t)), { y: 230 }, K.bez(0.08, 0.85, 0.25, 1)).from(t, 0.22, { o: 0 }, "lin"); [...d.children].forEach((c, q) => { if (q) N(c).from(g[k][q].s - 0.03, 0.12, { o: 0 }, "lin"); }); });
      void t0;
    }
  }
  const box = { ...R, y: up && !WIDE ? R.y + Math.max(0, R.h - 240) : R.y, h: WIDE ? R.h : Math.min(R.h, 240) };
  for (const s of scenes) if (s.kind === "hero" && s.key) K.lockup(text, { ...s, lead: null }, { rect: box, align: WIDE ? "left" : "center", va: up ? "bottom" : "center", key: { cls: "st", size: pick(200, 160, 220) * Math.min(1.2, sz), in: K.enter.cut, sound: false }, leave: (n, t) => [[0, 0.7], [0.07, 1], [0.13, 0.28], [0.18, 0.9], [0.24, 0]].forEach(([d, o]) => n.to(t - 0.3 + d, 0.01, { o })) }).box.querySelectorAll(".st").forEach((d) => { d.style.position = "static"; });
  K.captions({ twice: true, parent: text, mode: "one", s0: 1, y: 0, d: 0.01, size: one / sz, clean: true, align: WIDE ? "left" : "center", va: up && !WIDE ? "bottom" : "center", box, skip: (l) => { const s = scenes[l.scene]; return s.kind === "stack" || (s.kind === "hero" && s.key && l.s >= s.keyAt - 0.05); } });
});
