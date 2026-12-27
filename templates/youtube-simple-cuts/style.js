// Simple cuts. Hard punch-ins on jump cuts, one slow push on the point, and a look at the real thing when there is one.
style((K) => {
  const { film, el, N, pick, W, H, V, sfx, scenes, Cam } = K, cam = new Cam().view(0, { face: pick([0.5, 0.42], [0.5, 0.44], [0.5, 0.42]), size: pick(0.2, 0.3, 0.3), max: 1.18 });
  const points = scenes.filter((s) => s.kind === "point"); let inn = false;
  for (const j of film.jumps) { if (points.some((s) => j > s.s - 0.4 && j < s.e + 0.2)) continue; inn = !inn; cam.zoom(j - 1e-3, inn ? 1.08 : 1, 1e-3); }
  points.forEach((s) => { cam.zoom(s.s, 1, 1e-3).zoom(s.s + 0.1, 1.07, Math.min(2.6, s.e - s.s - 0.2), "sine"); if (s.e < film.seconds - 0.2) cam.zoom(s.e, 1, 1e-3); });
  scenes.forEach((s) => { if (s.kind !== "receipt" || !s.graphic) return; K.covered(s.s, s.e); const r = el(null, "div.fill.rec"), l = document.getElementById("L-soft"); if (l && !l.dataset.used) { l.dataset.used = "1"; const f = el(r, "div.fill.soft"); f.appendChild(l); } N(r).show(s.s, s.e); K.graphic(r, s, pick({ x: 100, y: 480, w: 880, h: 800 }, { x: 90, y: 150, w: 900, h: 720 }, { x: 260, y: 110, w: 1400, h: 760 }), { max: 1.5, width: 940, enter: (e, t) => N(e).from(t, 0.6, { y: 60, r: -1.6, o: 0 }, "land") }); sfx(s.s + 0.1, "whoosh_soft", 0.2); });
  K.captions({ cls: "over", mode: "swap", size: pick(62, 50, 54), box: (l) => { const f = K.faceAt(l.s), h = pick(200, 130, 120); return pick({ x: 100, y: Math.min(1390, Math.max(1200, f ? f.y + f.h * 1.2 : 1250)), w: 780, h }, { x: 70, y: 890, w: 940, h }, { x: 260, y: 910, w: 1400, h: 110 }); } });
});
