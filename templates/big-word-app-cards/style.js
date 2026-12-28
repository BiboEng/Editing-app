// Big word and app cards. The room and a navy world take turns; a cream tile carries one into the other.
style((K) => {
  const { film, el, N, E, pick, SAFE, W, H, V, WIDE, sfx, scenes, lerp, clamp } = K, isCard = (s) => s.kind === "card";
  const sp = K.speaker({ need: pick(330, 210, 0), view: { face: pick([0.5, 0.55], [0.5, 0.62], [0.36, 0.45]), size: pick(0.19, 0.27, 0.36) } }), room = K.band(sp.cam, film.seconds / 2, { min: pick(260, 170, 560) });
  K.shade(sp.back, room.where === "above" ? "linear-gradient(180deg,rgba(0,0,0,.6),rgba(0,0,0,.28) 34%,transparent 58%)" : room.where === "below" ? "linear-gradient(0deg,rgba(0,0,0,.7),rgba(0,0,0,.3) 42%,transparent 62%)" : `linear-gradient(${room.where === "right" ? 270 : 90}deg,rgba(0,0,0,.66),transparent 62%)`, 0, 1e9, { hard: true });
  scenes.forEach((s, i) => { if (!isCard(s)) sp.cam.push(s.s, s.e, i % 2 ? 1.07 : 1, i % 2 ? 1 : 1.07); }); K.punches(sp.cam, []);
  // the navy world slides over the room and back
  const navy = el(null, "div.fill.navy"); navy.style.zIndex = 5; const nn = N(navy), on = { x: 0 }, off = { x: W * 1.02 }; nn.set(isCard(scenes[0]) ? on : off); const r = K.rng(3); for (let i = 0; i < 26; i++) { const d = el(navy, "i.star", { at: { x: r() * W, y: r() * H } }), q = 2 + r() * 3; d.style.width = d.style.height = q + "px"; N(d).set({ o: 0.2 + r() * 0.4 }); }
  scenes.forEach((s, i) => {
    if (!i || isCard(s) === isCard(scenes[i - 1])) return; const c = isCard(s), burn = s.change === "burn"; if (burn) { nn.to(s.s, 0.001, c ? on : off); return; }
    nn.to(s.s - 0.24, 0.5, c ? on : off, "heavy").to(s.s - 0.2, 0.18, { bx: 30 }, "in2").to(s.s + 0.02, 0.22, { bx: 0 }, "out3"); sfx(s.s, "whoosh_soft", 0.3);
    if (c) { // It rises to the chest from below, so it never crosses the face.
      const q = pick(110, 90, 110), f = sp.cam.at(s.s - 0.3).face, cx = f ? f.x + f.w / 2 : W / 2, y = Math.min(H - q * 1.25, f ? f.y + f.h * 1.3 : H * 0.72), t = el(null, "div.mover", { at: { x: Math.max(20, Math.min(W - q - 20, cx - q / 2)), y, w: q, h: q } }); t.style.borderRadius = q * 0.27 + "px"; N(t).show(s.s - 0.75, s.s + 0.42).from(s.s - 0.75, 0.42, { y: H - y + q, r: -24 }, "land").to(s.s - 0.04, 0.4, { s: 6, o: 0 }, "in2"); sfx(s.s - 0.4, "thump", 0.34); }
  }); film.burns.forEach((b) => sfx(b.t, "whoosh-1", 0.34));
  const area = pick({ x: 116, y: 420, w: 848, h: 860 }, { x: 90, y: 90, w: 900, h: 760 }, { x: 260, y: 110, w: 1400, h: 720 });
  for (const s of scenes) {
    if (isCard(s)) { K.covered(s.s - 0.05, s.e - 0.1); const g = K.orWord(s); if (g.graphic) { const m = K.graphic(navy, g, area, { max: 1.4, width: pick(860, 820, 900) }); if (m) N(m.el).to(s.s, s.e - s.s, { s: (N(m.el).z0 || 1) * 1.035 }, "lin"); } continue; }
    if (s.kind === "promise" && (s.key || s.lead)) {
      const L = K.lockup(null, s, { rect: { ...room, w: room.w, h: room.h }, align: WIDE ? "left" : "center", va: room.where === "above" ? "bottom" : "center", lead: { size: pick(92, 78, 92), in: K.enter.blur, gap: -6 }, key: { size: pick(200, 160, 210), in: K.enter.soft, sound: "ding-2", v: 0.2 } }), b = L.box.getBoundingClientRect(), kk = L.key && L.key.el.getBoundingClientRect(); L.box.style.zIndex = 32;
      if (kk) [["right", "top"], ["left", "bottom"]].forEach(([h, v]) => { const q = el(null, "div.brk", { at: { x: h === "right" ? Math.min(SAFE.x + SAFE.w - 64, kk.right + 4) : Math.max(SAFE.x, kk.left - 68), y: v === "top" ? kk.top - 26 : kk.bottom - 40 } }); q.style[h === "right" ? "borderLeft" : "borderRight"] = "0"; q.style[v === "top" ? "borderBottom" : "borderTop"] = "0"; N(q).show(s.keyAt, s.e).from(s.keyAt, 0.5, { x: h === "right" ? 80 : -80, y: v === "top" ? -80 : 80, o: 0 }, "land").to(s.e - 0.16, 0.16, { o: 0 }); }); void b; continue;
    }
    if (s.graphic && s.graphic.type === "icons") { const f = sp.cam.at(s.s + 0.3).face, q = pick(150, 120, 150); if (!f) continue; const its = s.graphic.items.slice(0, 4), side = Math.min(f.x - f.w * 0.42 - q - SAFE.x, SAFE.x + SAFE.w - q - f.x - f.w * 1.42) >= 0, low = Math.min(f.y + f.h * 0.6, SAFE.y + SAFE.h - q * (its.length > 2 ? 2.16 : 1)); its.forEach((it, i) => {
      // Beside the hair when there is room there. In a close-up they go lower, next to the jaw, where the head is narrower.
      const right = i % 2 === 1, x = side ? (right ? f.x + f.w * 1.42 : f.x - f.w * 0.42 - q) : clamp(right ? f.x + f.w * 1.42 : f.x - f.w * 0.42 - q, 36, W - q - 36), y = side ? f.y + f.h * (0.05 + Math.floor(i / 2) * 0.62) : low + Math.floor(i / 2) * q * 1.16, a = el(null, "div.app", { at: { x, y, w: q, h: q } }); K.icon(a, it.icon || "dot", q * 0.52, { mono: true, name: 1.6 }); N(a).show(s.s, s.e).set({ r: right ? 6 : -6 }).from(it.t, 0.5, { s: 0.2, o: 0, r: right ? 30 : -30 }, "pop").to(it.t + 0.5, Math.max(0.1, s.e - it.t - 0.7), { y: -14 }, "sine").to(s.e - 0.18, 0.18, { o: 0, s: 0.8 }, "in2"); sfx(it.t + 0.03, i % 2 ? "pop-2" : "pop-1", 0.32); }); }
  }
  const inRoom = (l) => !isCard(scenes[l.scene]) && !(scenes[l.scene].kind === "promise" && (scenes[l.scene].key || scenes[l.scene].lead));
  K.captions({ cls: "one", mode: "one", size: pick(168, 132, 176), s0: 0.82, y: 18, clean: true, align: WIDE ? "left" : "center", box: { ...room, y: room.where === "above" ? room.y + Math.max(0, room.h - 300) : room.y, h: Math.min(room.h, WIDE ? room.h : 300) }, skip: (l) => !inRoom(l) });
  K.captions({ cls: "light", mode: "rise", size: pick(52, 46, 52), box: pick({ x: 100, y: 1330, w: 780, h: 150 }, { x: 80, y: 890, w: 920, h: 120 }, { x: 260, y: 860, w: 1400, h: 120 }), skip: (l) => !isCard(scenes[l.scene]) });
  el(null, "div.fill.vig"); K.grain(0.1);
});
