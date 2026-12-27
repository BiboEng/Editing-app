// Best moments reel. Two layouts that morph into each other, and a full-screen line now and then.
style((K) => {
  const { film, el, N, E, pick, SAFE, W, H, V, WIDE, sfx, scenes, Cam } = K, v = film.look.variant, root = K.root; void root;
  if (!film.look.custom) K.paint({ cobalt: "#5b8cff", bold: "#ffd21f", neon: "#4be38a" }[v] || "#ff6a1f");
  const BAND = pick({ x: 24, y: 968, w: 1032, h: 912 }, { x: 640, y: 40, w: 400, h: 1000 }, { x: 1180, y: 60, w: 680, h: 960 }), SLOT = pick({ x: 100, y: 285, w: 880, h: 540 }, { x: 50, y: 60, w: 550, h: 760 }, { x: 100, y: 90, w: 1000, h: 720 }), LOW = pick({ x: 100, y: 846, w: 880, h: 96 }, { x: 50, y: 850, w: 550, h: 150 }, { x: 100, y: 850, w: 1000, h: 130 });
  const full = { rect: { x: 0, y: 0, w: W, h: H }, face: pick([0.5, 0.4], [0.5, 0.42], [0.5, 0.42]), size: pick(0.2, 0.32, 0.34), max: 1.3 }, split = { rect: BAND, rad: 44, face: pick([0.5, 0.4], [0.5, 0.36], [0.5, 0.4]), size: pick(0.4, 0.3, 0.34), max: 1.7 };
  const back = el(null, "div.fill.back"), l = document.getElementById("L-soft"); if (l) back.appendChild(l); el(back, "div.fill.veil"); const cam = new Cam({ cls: "band" }), kind = (s) => (s.kind === "split" ? "split" : "full");
  scenes.forEach((s, i) => { if (i && kind(s) === kind(scenes[i - 1])) return; cam.view(i ? s.s - 0.36 : 0, kind(s) === "split" ? split : full, i ? 0.62 : 0, "heavy"); if (i) sfx(s.s - 0.05, "whoosh_soft", 0.24); });
  K.punches(cam, film.jumps.filter((j) => !scenes.some((s, i) => i && Math.abs(s.s - j) < 0.45 && kind(s) !== kind(scenes[i - 1]))), 1.1); const end = scenes.at(-1); if (end.kind === "full" && end.e - end.s > 2) cam.zoom(end.e - 1.7, 1.09, 1.4, "glide");
  if (!V) void 0; else scenes.forEach((s) => { if (s.kind !== "split") return; const r = el(null, "div.rule", { at: { x: 540 - 60, y: 950, w: 120 } }); N(r).show(s.s, s.e).from(s.s + 0.1, 0.4, { sx: 0 }, "land").to(s.e - 0.3, 0.2, { sx: 0 }, "in2"); });
  scenes.forEach((s, i) => {
    if (s.kind === "split") { const g = K.orWord(s); if (g.graphic) K.graphic(null, g, SLOT, { max: 1.25, width: pick(820, 620, 900) }); return; }
    if (s.kind === "line" && (s.key || s.lead)) {
      K.covered(s.s - 0.1, s.e); const f = el(null, "div.fill.flat"); f.style.zIndex = 45; N(f).show(s.s - 0.1, s.e + 0.2).from(s.s - 0.1, 0.18, { o: 0 }).to(s.e - 0.1, 0.26, { s: 2.6, o: 0 }, "in3"); K.lockup(f, s, { rect: pick({ x: 100, y: 560, w: 880, h: 640 }, { x: 80, y: 260, w: 920, h: 560 }, { x: 260, y: 220, w: 1400, h: 640 }), out: 1e8, lead: { size: pick(96, 88, 110), in: K.enter.slam, lines: 3 }, key: { size: pick(190, 160, 220), in: K.enter.slam, sound: "impact-1", v: 0.3, lines: 2 } }); sfx(s.s, "swish-1", 0.24); return;
    }
    if (!i && s.key) { const r = K.band(cam, 0.5, { min: pick(200, 150, 520) }); K.lockup(null, { ...s, keyAt: -0.5, lead: null }, { cls: "hook", rect: r.where === "above" ? r : { ...r, h: Math.min(r.h, 330) }, align: WIDE ? "left" : "center", va: r.where === "above" ? "bottom" : "top", key: { size: pick(82, 70, 92), in: () => {}, lines: 3, sound: false }, out: Math.min(s.e, 3.2) }).n.show(0, Math.min(s.e, 3.2)); s.hook = Math.min(s.e, 3.2); }
  });
  const mode = v === "bold" ? "pop" : v === "cobalt" ? "box" : "rise", at = (l) => scenes[l.scene], big = (l) => at(l).kind === "line" && (at(l).key || at(l).lead);
  K.captions({ cls: "over", mode, upper: v === "bold", size: pick(66, 54, 64), box: LOW, skip: (l) => at(l).kind !== "split" });
  K.captions({ mode, upper: v === "bold", size: pick(74, 62, 72), box: (l) => { const f = K.faceAt(l.s) || cam.at(l.s).face, y = f ? f.y + f.h * 1.16 : 1200, h = pick(200, 150, 160); return pick({ x: 100, y: Math.min(1560 - h, Math.max(y, 1180)), w: 780, h }, { x: 80, y: Math.min(1010 - h, Math.max(y, 780)), w: 920, h }, { x: 360, y: Math.min(1000 - h, Math.max(y, 800)), w: 1200, h }); }, skip: (l) => at(l).kind === "split" || big(l) || (at(l).hook && l.s < at(l).hook - 0.2 && K.band(cam, l.s, { min: pick(200, 150, 520) }).where === "below") });
});
