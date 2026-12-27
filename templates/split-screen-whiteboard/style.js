// Split-screen whiteboard. Board and speaker share the frame; two or three times the board lifts away for big words.
style((K) => {
  const { film, el, N, E, pick, SAFE, W, H, V, WIDE, sfx, Cam, scenes } = K;
  const BOARD = pick({ x: 0, y: 0, w: 1080, h: 960 }, { x: 0, y: 0, w: 1080, h: 540 }, { x: 0, y: 0, w: 1180, h: 1080 });
  const HALF = pick({ x: 0, y: 960, w: 1080, h: 960 }, { x: 0, y: 540, w: 1080, h: 540 }, { x: 1180, y: 0, w: 740, h: 1080 });
  const AREA = pick({ x: 100, y: 285, w: 880, h: 560 }, { x: 80, y: 60, w: 920, h: 365 }, { x: 100, y: 90, w: 980, h: 760 });
  const CAP = pick({ x: 100, y: 862, w: 880, h: 84 }, { x: 80, y: 446, w: 920, h: 74 }, { x: 100, y: 892, w: 980, h: 110 });
  const split = { rect: HALF, face: pick([0.5, 0.44], [0.5, 0.47], [0.5, 0.42]), size: pick(0.36, 0.44, 0.3), max: 1.5 };
  const full = { rect: { x: 0, y: 0, w: W, h: H }, face: pick([0.5, 0.52], [0.5, 0.58], [0.34, 0.46]), size: pick(0.2, 0.3, 0.34), max: 1.35 };
  const isFull = (s) => s.kind === "full", MOVE = 0.7;

  const cam = new Cam(), shade = el(null, "div.shade");
  scenes.forEach((s, i) => { if (!i || isFull(s) !== isFull(scenes[i - 1])) { const v = isFull(s) ? full : split; if (s.change === "burn" || !i) cam.view(s.s, v); else cam.view(s.s - MOVE * 0.55, v, MOVE, "heavy"); } });
  // A jump under a layout move is already hidden, so only the others get a small push.
  K.punches(cam, film.jumps.filter((j) => !scenes.some((s, i) => i && Math.abs(s.s - j) < 0.5 && (isFull(s) !== isFull(scenes[i - 1]) || s.change === "burn"))), 1.07);

  const board = el(null, "div.board", { at: BOARD }), b = N(board), off = pick({ yp: -100 }, { yp: -100 }, { xp: -100 }), on = pick({ yp: 0 }, { yp: 0 }, { xp: 0 });
  scenes.forEach((s, i) => { const f = isFull(s); if (!i) { if (f) b.set(off); return; } if (f === isFull(scenes[i - 1])) return; if (s.change === "burn") b.to(s.s, 0.001, f ? off : on); else { b.to(s.s - MOVE * 0.55, MOVE, f ? off : on, "heavy"); sfx(s.s - 0.05, "whoosh_soft", 0.26); } });
  film.burns.forEach((x) => sfx(x.t, "whoosh-1", 0.34));

  for (const s of scenes) {
    if (!isFull(s)) {
      const g = s.graphic ? s : { ...s, graphic: s.key ? { type: "word", text: s.key, t: s.keyAt } : null };
      if (g.graphic) K.graphic(board, g, AREA, { max: pick(1.25, 1.1, 1.35), width: pick(800, 880, 820) });
      continue;
    }
    const mid = Math.min(s.s + 0.6, (s.s + s.e) / 2), room = K.band(cam, mid, { min: pick(230, 170, 520) }), above = room.where === "above";
    const g = N(el(shade, "div.fill")).show(s.s - 0.2, s.e + 0.2).from(s.s - 0.1, 0.5, { o: 0 }).to(s.e - 0.2, 0.3, { o: 0 }); g.el.style.background = above ? "linear-gradient(180deg,rgba(0,0,0,.5),rgba(0,0,0,.22) 30%,transparent 48%)" : room.where === "below" ? "linear-gradient(0deg,rgba(0,0,0,.62),rgba(0,0,0,.3) 38%,transparent 60%)" : `linear-gradient(${room.where === "right" ? 270 : 90}deg,rgba(0,0,0,.6),rgba(0,0,0,.25) 45%,transparent 70%)`;
    if (!s.key && !s.lead) continue;
    const box = el(null, "div.big", { at: { x: room.x, y: room.y, w: room.w }, audit: "text" }), out = s.e - 0.12; box.style.textAlign = WIDE ? "left" : "center";
    const put = (txt, cls, size, t0) => { if (!txt) return; const d = el(box, "div"); d.style.marginBottom = size * 0.08 + "px"; const ws = K.words(d, K.split(txt)); if (cls) ws.forEach((w) => w.classList.add(cls)); K.fit(d, size, room.w, 1e6, 48); ws.forEach((w, i) => { const said = film.words.slice(s.words[0], s.words[1] + 1).find((q) => q.s >= t0 - 0.05 && q.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") === w.textContent.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")), t = Math.min(out - 0.5, said ? said.s - 0.02 : t0 + i * 0.12); N(w).from(t, 0.42, { y: 40, o: 0, s: 0.92 }, "land"); if (cls) sfx(t + 0.03, "pop-1", 0.28); }); };
    put(s.lead, "", pick(84, 72, 84), s.leadAt); put(s.key, "k", pick(148, 124, 150), s.keyAt);
    const h = box.offsetHeight, z = Math.min(1, room.h / h); N(box).set({ s: z }).show(s.s - 0.05, s.e); box.style.transformOrigin = WIDE ? "0 0" : "50% 0"; box.style.top = room.y + (above ? room.h - h * z : WIDE ? (room.h - h * z) / 2 : Math.min(60, (room.h - h * z) / 2)) + "px"; N(box).to(out - 0.14, 0.16, { o: 0, y: -16 }, "in2");
  }

  const sceneOf = (l) => scenes[l.scene];
  K.captions({ cls: "ink", size: pick(54, 48, 56), mode: "rise", y: 8, blur: 0, box: CAP, skip: (l) => isFull(sceneOf(l)) });
  // On a full shot the spoken words show until the big ones take over.
  K.captions({ cls: "light", size: pick(76, 64, 72), mode: "rise", box: (l) => { const r = K.band(cam, l.s, { min: pick(180, 140, 460) }); return r.where === "above" ? { ...r, y: r.y + r.h - Math.min(r.h, 220), h: Math.min(r.h, 220) } : { ...r, h: Math.min(r.h, 260) }; }, skip: (l) => { const s = sceneOf(l); return !isFull(s) || ((s.key || s.lead) && l.e > Math.min(s.lead ? s.leadAt : 1e9, s.key ? s.keyAt : 1e9) + 0.12); } });
});
