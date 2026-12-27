// Numbered list. The camera never moves; the list and the card do all the work.
style((K) => {
  const { film, el, N, pick, SAFE, V, WIDE, sfx, scenes } = K, items = scenes.filter((s) => s.kind === "item"), n = items.length, two = n >= 5 && !WIDE;
  // The face sits right under the list, so the card below still has room to clear the chin.
  const listEnd = pick(286 + 82 + (two ? Math.ceil(n / 2) : n) * (n > 6 ? 54 : n > 4 ? 60 : 72), 58 + 62 + n * 51, 0), B = film.base, b0 = B.boxes[0], f0 = B.faces.find(Boolean) || B.face, below = f0 ? (b0.y + b0.h - f0.y - f0.h / 2) / f0.h : 3;
  // The footage has to reach the bottom of the frame, so a larger face also sits higher: take the largest that leaves the list free.
  const big = pick(Math.max(0.17, Math.min(0.23, (1920 - listEnd - 30) / (below + 0.84) / 1920)), Math.max(0.21, Math.min(0.28, (1080 - listEnd - 20) / (below + 0.84) / 1080)), 0.33), fh = big * K.H;
  const sp = K.speaker({ low: pick([0.5, Math.max(0.42, (listEnd + 30 + fh * 0.9) / 1920)], [0.5, Math.max(0.44, (listEnd + 20 + fh * 0.88) / 1080)], [0.62, 0.42]), lowSize: big, need: pick(two ? 130 + Math.ceil(n / 2) * 52 : 130 + n * 62, 200, 0), view: { face: pick([0.5, 0.5], [0.5, 0.6], [0.62, 0.42]), size: pick(0.17, 0.26, 0.33) } }), f = sp.cam.at(film.seconds / 2).face;
  K.shade(null, WIDE ? "linear-gradient(90deg,rgba(0,0,0,.72),rgba(0,0,0,.45) 34%,transparent 58%)" : "linear-gradient(180deg,rgba(0,0,0,.62),rgba(0,0,0,.34) 26%,transparent 44%)", 0, 1e9, { hard: true });
  const size = pick(n > 6 ? 36 : n > 4 ? 40 : 48, 34, 46), step = size * 1.5, top = pick(286, 58, 150), left = pick(120, 70, 110), colW = pick(430, 460, 640);
  const title = el(null, "div.title", { text: film.title, at: { x: WIDE ? left : SAFE.x, y: top, w: WIDE ? 760 : SAFE.w }, audit: "text" }); title.style.textAlign = WIDE ? "left" : "center"; K.fit(title, pick(54, 48, 66), WIDE ? 760 : SAFE.w, pick(66, 58, 160), 30);
  const y0 = top + title.offsetHeight + pick(22, 14, 34), rows = two ? Math.ceil(n / 2) : n;
  items.forEach((s, i) => {
    const col = two ? Math.floor(i / rows) : 0, x = two ? left + col * colW : WIDE ? left : left + 40, r = el(null, "div.row", { at: { x, y: y0 + (i % rows) * step }, audit: "text" }); r.style.fontSize = size + "px"; el(r, "b", `${i + 1}.`); const name = el(r, "span", { style: { position: "relative" } }), w = el(name, "span.w", s.key || (s.graphic && s.graphic.text) || ""), hot = el(name, "span.hot", w.textContent); K.fit(name, size, (two ? colW : WIDE ? 700 : 780) - 60, step, 22);
    w.style.display = "inline-block"; Object.assign(hot.style, { position: "absolute", inset: 0, zIndex: 1 }); N(hot).show(s.s, s.e); N(w).set({ o: 1 }).from(s.s, 0.001, { o: 0 }); 
  });
  // The card sits over the chest, clear of the chin, and is replaced on the exact frame of the cut.
  const chin = f ? f.y + f.h * 1.1 : K.H * 0.6, full = pick(700, 560, 780), ch = Math.round(Math.max(pick(230, 190, 300), Math.min(full * 0.5625, pick(1590, 1030, 9999) - Math.max(chin + 20, pick(1130, 700, 0))))), cw = Math.round(ch / 0.5625), card = pick({ x: 540 - cw / 2, y: Math.min(1590 - ch, Math.max(chin + 20, 1130)) }, { x: 540 - cw / 2, y: Math.min(1030 - ch, Math.max(chin + 10, 700)) }, { x: 110, y: 1010 - ch });
  const GROUND = [["#ffffff", 0], ["#15171c", 1], ["#1d3fbb", 1], ["#e9e4da", 0], ["#0f6b4f", 1], ["#d9dde3", 0], ["#7a2f1d", 1]]; let k = 0; const space = WIDE ? card.y - (y0 + rows * step) > 10 : true;
  scenes.forEach((s, i) => {
    const g = K.orWord(s); if (!g.graphic || s.kind !== "item" || !space) return; const [bg, dark] = GROUND[k++ % GROUND.length], t = i ? s.s + 1 / 30 : -0.1, slot = el(null, "div.slot" + (dark ? ".dark" : ""), { at: { ...card, w: cw, h: ch }, audit: "box" }); slot.style.background = bg;
    N(slot).show(s.s, s.e).from(t, 0.29, { o: 0 }, "out3").from(t, 0.41, { y: 64 }, "out3"); K.graphic(slot, { ...g, s: s.s - 9, e: s.e + 9, graphic: { ...g.graphic, t: s.s } }, { x: 34, y: 28, w: cw - 68, h: ch - 56 }, { solid: true, enter: () => {}, quiet: true, max: 1.5, width: cw - 60, out: 1e8, audit: false });
  });
  // Captions are off in this look until someone asks for them; then they sit under the card.
  if (film.look.captions.place !== "auto" || film.look.captions.size !== 1) K.captions({ size: pick(44, 36, 44), mode: "rise", box: pick({ x: 100, y: 1480, w: 780, h: 100 }, { x: 100, y: 990, w: 880, h: 60 }, { x: 1000, y: 920, w: 820, h: 90 }) });
});
