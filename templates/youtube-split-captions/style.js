// Split captions. The camera holds still and only changes size on a cut; the phrase sits either side of the face.
style((K) => {
  const { film, el, N, E, pick, SAFE, W, H, V, WIDE, sfx, scenes, Cam, track } = K, cam = new Cam().view(0, { face: pick([0.5, 0.46], [0.5, 0.55], [0.5, 0.44]), size: pick(0.18, 0.26, 0.32), max: 1.3 });
  let tight = false; for (const j of film.jumps) { tight = !tight; cam.zoom(j - 1e-3, tight ? 1.12 : 1, 1e-3); }
  const own = (s) => s.kind === "screen" || s.kind === "chapter"; let ch = 0; film.burns.forEach((b) => sfx(b.t, "whoosh-1", 0.34)); cam.push(0, 0.5, 1.12, 1, "out3");
  for (const [i, s] of scenes.entries()) {
    if (own(s)) K.covered(s.s, s.e);
    if (own(scenes[i - 1] || {}) && !own(s)) { const z = cam.zoomN.at(s.s + 0.01); cam.zoom(s.s - 1e-3, z * 1.09, 1e-3).zoom(s.s + 1e-3, z, 0.45, "out3"); }
    if (s.kind === "split" && (s.lead || s.key)) {
      const f = cam.at(s.s + 0.05).face, z = Math.max(1, ...[0.05, 0.5, 0.9].map((q) => cam.zoomN.at(s.s + (s.e - s.s) * q))), g = f && { x: f.x + f.w / 2 - (f.w / 2) * 1.12, w: f.w * 1.12 };
      if (WIDE && f) {
        const gap = 70, lw = g.x - gap * 1.4 - SAFE.x, rx = g.x + g.w + gap * 1.4, rw = SAFE.x + SAFE.w - rx, y = Math.max(190, f.y + f.h * 0.12), side = (part, x, w, al) => { if (w < 150) return; K.lockup(null, { ...s, lead: part === "lead" ? s.lead : null, key: part === "key" ? s.key : null }, { rect: { x, y, w, h: 420 }, align: al, va: "top", lead: { size: 78, in: K.enter.blur, lines: 3 }, key: { size: 128, in: K.enter.blur, lines: 2, min: 54 } }); };
        if (!s.lead) side("key", rw >= lw ? rx : SAFE.x, Math.max(lw, rw), rw >= lw ? "left" : "right"); else { side("lead", SAFE.x, lw, "right"); side("key", rx, rw, "left"); } void z;
      } else { const r = K.band(cam, s.s + 0.3, { min: pick(260, 170, 0) }); K.shade(cam.box, r.where === "above" ? "linear-gradient(180deg,rgba(0,0,0,.5),transparent 42%)" : "linear-gradient(0deg,rgba(0,0,0,.62),transparent 52%)", s.s - 0.1, s.e + 0.1); K.lockup(null, s, { rect: { ...r, h: Math.min(r.h, 420) }, va: r.where === "above" ? "bottom" : "top", lead: { size: pick(74, 62, 0), in: K.enter.blur }, key: { size: pick(148, 120, 0), in: K.enter.blur, lines: 2 } }); }
      continue;
    }
    if (s.kind === "screen") { const d = el(null, "div.fill.dark"), g = K.orWord(s); N(d).show(s.s, s.e).from(s.s, 0.3, { o: 0 }); if (g.graphic) { const m = K.graphic(d, g, pick({ x: 100, y: 420, w: 880, h: 900 }, { x: 90, y: 110, w: 900, h: 820 }, { x: 300, y: 110, w: 1320, h: 820 }), { max: 1.45, width: 900 }); if (m) N(m.el).to(s.s, s.e - s.s, { s: (N(m.el).z0 || 1) * 1.02 }, "lin"); } sfx(s.s + 0.05, "swish-1", 0.2); continue; }
    if (s.kind === "chapter") {
      ch++; const d = el(null, "div.fill.dark"), x = pick(110, 100, 260), y = pick(800, 430, 440); N(d).show(s.s, s.e); el(d, "div.num", { text: String(ch).padStart(2, "0"), at: { x, y: y - 64 } }); const t = el(d, "div.typed", { at: { x, y, w: pick(860, 880, 1400) }, audit: "text" }), txt = s.key || film.title, sp = el(t, "span"), cs = K.chars(sp, txt), c = el(t, "i.caret"); K.fit(t, pick(112, 104, 128), pick(860, 880, 1400), 320); const step = Math.min(0.055, (s.e - s.s - 0.7) / cs.length); cs.forEach((q, k) => { N(q).from(s.s + 0.2 + k * step, 0.01, { o: 0 }); if (k % 2 === 0) sfx(s.s + 0.2 + k * step, "tick-3", 0.14); }); K.tick((n) => { c.style.opacity = Math.floor((n - s.s) * 2.4) % 2 ? 0 : 1; }, s.s, s.e);
    }
  }
  K.captions({ cls: "over", mode: "rise", size: pick(60, 50, 52), box: pick({ x: 100, y: 1330, w: 780, h: 170 }, { x: 70, y: 900, w: 940, h: 120 }, { x: 260, y: 900, w: 1400, h: 110 }), skip: (l) => scenes[l.scene].kind !== "talk" });
});
