# Style specs (working notes)

Condensed from each style's `SKILL.md` and `docs/style.md` in `reels-edit` at commit `efac437`.
Frame numbers are for 1080x1920 unless noted. These are the rules the website templates follow.

## Shared rules (reels-shared, motion-toolkit)
- Safe box 9:16: x 100-980, y 270-1590. Below y 1150 keep x under 890 (max 700 px wide if centred). Text, logos, eyes, mouth, card edges stay inside.
- Captions: hard swap on the word, never before it is said, never animate letter-spacing. Never on the face.
- Only words, numbers and claims from the footage. Never invent a call to action. Real logos only to name a tool.
- Audio: -14 LUFS integrated, peak under -1 dBFS. Music about 16-18 LU under the voice.
- Curves: `kit.land` arrive, `kit.heavy` big objects, `kit.whip` state change, `kit.leave` exit. No even staggers: react(i) = 0,4,9,15,22,30 frames at 60 fps.
- Seek safe: everything is a function of timeline time. No timers, no rAF, no infinite repeats.
- Kit: 26 sfx, 4 beds (upbeat 96 BPM, calm, steady, warm-pulse 76 BPM), 7 burns v + h with peak_frame in burns.json. All MIT, made in code.

## split-screen-whiteboard  [talking video | 9:16 | cutout: no]
- Board y 0-960 #f9f9f8, faint 60 px grid. Content y 276-850. Captions y 872-940, Geist 50 semibold. Speaker below, 130 px+ above head.
- 2-3 times the board lifts (0.7 s, one move) and the speaker fills the frame with big words above head: Geist bold 112, white, key word orange #e8501f, y 404.
- Parts rise 46 px + fade 0.5 s, then still. Orange outline = being named, green check = done. White cards, thin grey lines, soft shadow. Ink #202020.
- One picture per sentence, 2-4 s. Scene cleared 0.22 s before next. Film burns at hook>body>CTA. Speech at 1.08x.

## numbered-list-overlay  [talking video | 9:16 | cutout: no]
- One locked shot. Title Inter 600 46 px y 308 centred, starts with the number. All numbers visible from frame 1, names missing until said; live item amber #eea963, others white.
- List: >=5 items two columns (numbers x 124/569, names x 173/620), 31 px step 45 (7-10) or 33 px step 49 (5-6); <=4 one column. Labels 2-4 words, <=24 chars.
- One 700x394 card per item over lower chest (x 190-890, ends by y 1590): old card gone in one frame, new rises 64 px cubic-out .41 s, fades .29 s. Different layout and ground each time (pair, lineup, levels, split, halo, grid, photo).
- No captions, zooms, transitions, sfx. Soft 76 BPM pulse at -28 LUFS.

## gradient-backdrop-explainer  [talking video | 9:16 | cutout: YES head+mic]
- Still dark two-tone gradient (navy #001747>#022250; also petrol, forest, plum, rust) behind the head, melting to the room between y 760-1780. Never animated.
- Lockup above head y 285-650: Archivo 900 lowercase #fdfbff + Playfair italic 400 lapped over, 26 px cut-out gap. Blue selection box, handles, cursor.
- Canvas #121114: camera whips (.36-.5 s) to 820 px app panels, max 4 rows; pull back shows all. Room view at least twice.
- Captions Archivo 500 58 px 1-3 words above head. Backdrop slides down/lifts in .5 s. No music. New picture every .8-2.5 s.

## giant-text-behind-head  [talking video | 9:16 | cutout: YES person]
- Headline x 113-968 drawn tall caps, stacked twice behind head, rows y 311-605 (290/330 high). Small line above 70-74 px, words drop from 34 px above and settle .5 s.
- Entrances: slide (opposite sides 130 px .85 s), glow (cyan>white), wipe (red edge), cells (40 px blocks), goo. A different one each time.
- White; cyan #45dcf6 only while arriving/labels; red #e23a4e only for the line that hurts. Camera creeps 4-5%.
- Scene swap every 1.4-3.5 s with full-screen graphic: orbit page, phone on black, three cards, video call. Sfx on each change. One negative flash max.

## stacked-word-captions  [talking video + optional b-roll | 9:16 | cutout: YES head]
- Every word Inter Bold white, sheen to rgb(153,155,158) at baseline, 100 px one at a time just above head (top of head y~500), hard swap. Stacks 120 px lines slide up 280 px, 2 s settle, leading .52-.70 em; hero 155 px.
- Camera always scaling about centre, words included: pull 1.387>1 (2.89 s), drift 1%/s, punch 1>1.19, push 1>1.15. 180 degree shutter.
- Voice only. No colour, cards, music, sfx. Soft .2 s defocus on cuts. One hero word a video, strobe out max twice.

## video-on-top-reaction  [talking video + user clips | 9:16 | cutout: YES (comet behind head only)]
- Three layouts only: speaker full frame (~55%), split with clip on top and speaker below (~20%, straight seam y 960, no border), full-screen clip (~25%). Locked camera; moves are .62 s planned punches/slides.
- Headline: Inter Tight italic 500 lead 74-112 px, key word 212-340 px weight 780 white>warm grey, letters blur in .045-.06 s apart, comet of light round it once (1.6 s).
- Captions Inter Tight 640 58 px, 2-5 words, y 1236 (chest) or y 992 under seam; words blur in .15 s. Big lines: 54 px italic lead + 132 px key.
- Burns screened at full strength, peak on first frame of new shot, 3-4. Music 19.5 dB under. Needs the user's own clips.

## dark-spotlight-text  [talking video | 9:16 | cutout: YES]
- Room graded dark (.78), speaker 1.04, one top light beam. Wide: face centre (540,1315) 205 px wide, hair top y 1120. Close: face (540,1209) 450 px wide, hair y 780.
- Three scene kinds: wide (4.5-6 s, two lockups with a click between), black card (1.5-2.2 s, one giant word, two arcs), close (3-4 s). ~1 scene per 3.5 s, max 7. Open and end on speaker.
- Type: thin Helvetica Neue Light 56-68 (fallback Inter Tight), script orange 126-132, big bold 166-236 silver gradient with orange full stop. Orange #ff6a1f.
- Rows wide: thin y 846, script y 866, big y 998-1028 (lower third behind head). Changes: defocus or burn only (max 4). Music .26 bed-steady.

## glass-ui-graphics  [talking video | 9:16 | cutout: YES]
- One scene per sentence, one colour world + one glass object that pictures it. Studio navy #15427f>#040f26 with speaker cutout (~half), else graphic-only: near-black glass tile, red flood, green flood, violet, orange.
- Cutout box 1370x1318 at left -104 top 805, hair top y 910. Words y 290-880: Inter Tight 300 54-80 px, 800 200-262 px; one lime italic serif word per film.
- Scenes push into each other (.42 s out, 8-frame dissolve, .85 s settle), never cut. Max 3-4 burns at 60%. Objects: phone, tile, orb with cards, bubble, app tiles. Music .26 bed-upbeat.

## big-word-app-cards  [talking video | 9:16 | cutout: no]
- Room full frame with top shade; one huge word at a time above head Inter Tight 700 158 px, blur-pop .15 s, gone when next lands, top 400-640. Navy world alternates (~half).
- Cream tile 100 px drops on chest and becomes the next object: app card 900x1600, hub + constellation, 16:9 player 840x473 with orange scrub bar. Dark glass app tiles 136 px beside head.
- One serif italic lead-in 92 px over the 180 px promise word, viewfinder brackets. Grain .16 + vignette. Burns max 3-4 at .62.

## scrapbook-collage  [talking video | 9:16 | cutout: YES]
- Rotates four scenes: close-up, wide (words on wall), cross collage of six duotone tiles with cutout, long scrapbook board (polaroid, notebook, stopwatch, alert cards) 5-7 s. Scene every 3-4 s, max 8. Open/end close-up.
- Type: small Inter Tight 600 66 px, huge 700 176-360 px with orange bar/pill, Bebas caps 184-272, one script word, Caveat handwriting. Orange #ff6a1f, ink #15110e, paper #e9e7e4.
- Changes alternate swipe right (18 frames, sideways blur) and film burn. One slow push per shot. Music .28 bed-upbeat.

## glowing-keywords  [talking video | 9:16 | cutout: YES (script word behind head)]
- One uncut shot. Lead line Inter Tight 500 56 px types word by word over heavy lowercase keyword Inter Tight 800 160-230 px that forms letter by letter out of blur. Lockup at x 150, y 540. White with warm bloom, one orange accent.
- Keyword every 1.5-2.5 s, thin light arcs round it, orange underline dash. 2-3 tableaux per film: comet of light sweeps, drops cards (photo or numbered tiles), script word (Kaushan 160-216 px, -3 to -7 deg) writes behind head.
- Camera 1.2 / 1.0 slow .75 s sine zooms every 3-4 s and on each source cut. No hard cuts, no burns. .7 s hold at the end. Music .26 bed-upbeat.

## chrome-serif-text  [talking video | 9:16 | cutout: YES]
- Big word behind head: Playfair Display italic chrome gradient 320 px fit to 800 px wide, baseline just under top of hair; letters blur in 35 ms apart. Lead-in Inter Tight 500 40 px. One big word every 2-2.5 s, 4-8 letters.
- Objects behind speaker: three tall picture cards, five frosted bars, glowing line graph finale. Dark glass chips in front (ticker, bell, check pill). One full-screen picture card with the key phrase 1.3-2 s.
- Warm lifted grade. Burns 2 in 18 s. Music bed-warm-pulse ducked. Orange #ff6a1f.

## paper-pop-out  [talking video | 9:16 | cutout: YES head]
- Paper #F2F1ED with grain + palm shadow. Speaker band x 0 y 1092 w 1080 h 900 radius 64; head breaks out ~100 px+ over its top edge. Card 864x486 at (108,298) radius 34 above. Seam caption y 878 Inter Tight 700 68 px black.
- Full shot captions y 1380: DM Serif italic 56 px over grotesk 100 px keyword. B-roll cards full screen with accent outline trace, serif caps 96 px at y 1190. New picture every 1.8-2.5 s, none past 3.5 s.
- Moves: slide in from right .5 s [.42,0,.2,1]; full/split morph .5 s. Counter, chapter card, logo grid optional. No music, no whoosh on cuts.

## demo-board-shorts  [talking video | 9:16 | cutout: optional head breakout]
- White board above speaker, three states: full, split (board in 100,280,880x540), canvas (100,280,880x955). Camera flies along drawn lines between scenes (.75 s). Head can break out over band (seam y 1060).
- Recreated app windows, cursor clicks on the word, phones, text threads, websites, checklists that come back fuller. Jump cuts hide inside state moves. Floating mode alternative with burns.
- Captions: split black grotesk y 878, full white two-tier, canvas serif caps y 1380. No music by default.

## long-video-to-reels  [talking video | 9:16 | cutout: no]
- Finds best 25-60 s moments. Layouts: full (captions y 1300) and split (speaker band x 24 y 968 1032x912 radius 44, accent line y 952, graphics slot y 280-840, captions y 900) over blurred darkened footage. Morph .62 s, switch every 6-10 s.
- Frame 0 has hook title 74 px + figure. Figures: notifs, logos, hub, odometer counter, checklist, table, chart, app window, image. Captions 62-70 px 1-3 words, styles soft / bold / box. auto_punch 1.12 on cuts, push 1.08 on payoff.
- Montserrat + Helvetica italic accent, orange. Six brand presets. No music unless asked.

## podcast-clip-styles  [talking video (podcast) | 16:9 default, 9:16 | cutout: optional]
- One sentence, one scene, one picture idea. Two grounds (light, dark) + footage rotate; never same twice. Five looks: warm-serif (16:9 brown/cream italic serif), amber-caps (16:9 tall white/gold caps), cyan-glow (16:9 dark, cyan bar), gold-script (9:16 gold pen), yellow-caps (9:16 wide yellow captions, torn photos).
- No hard cuts: camera moves over a board (right/down only), dissolve through blur, sweep. 1-2 burns. Never grade the footage. Frame 1 is the face. Runs on Linux per its docs.
- 16:9 safe: x 100-1820. Music optional 9-13 LU under.

## dreamy-landscape-explainer  [voice/audio only or script | 9:16 60 fps | cutout: no | faceless]
- Soft storybook landscapes (5 bundled worlds, made in code) with faint 0s and 1s in sky. Headline line 1 Inter 700 96 px #d6d8d8 baseline y 350, line 2 Lora Italic 103 px peach #ffa382 baseline y 454, words from 22 px right + 16 px blur, .08 s apart.
- Frosted glass cards 880 wide radius 44 act the step: prompt typing, terminal, progress, icon, folder, cursor, button, fan, phones, wheel. Orange = pressed, lime = done. World scale 1.107>.994 in .58 s then push 1.05.
- Scenes 3.5-9 s, hard cut after an empty beat. Cream end card. Voice -15, music bed-steady -26 LUFS.

## museum-poster-reel  [voice/audio only or script | 9:16 30 fps | cutout: no | faceless]
- ~15 s, six posters, six lines (~44 words), camera moves with no cuts. Near-black #0b0908, cream #f3e7cf, deep red #b3121f. League Gothic caps, Inter Tight, Tinos, Kaushan. One gold object per line (magnet, telephone, hourglass, framed bust, dollar), slow 3D sway, bloom.
- Bundled pictures: MIT / public domain. Music 12 LU under voice.

## paper-cutout-explainer  [voice/audio only or script | 9:16 | cutout: no | faceless]
- ~24 s paper stop-motion, 7 captions: script lead (Kaushan) over one big JetBrains Mono Bold word, small Inter Tight tail, y 1262-1592 on dark foot. Torn sheets wipe, cutouts land with overshoot on 3-frame holds, tower climb, newspaper headline struck out, board with notes, TV end.
- Cream border #f1ece2, near-black, sky blue, mustard, orange #ff6a1f. Bodoni falls back to Georgia off Mac.

## clean-grey-explainer  [voice/audio only or script | 9:16 60 fps | cutout: no | faceless]
- Flat #e5e5e5. Narration word by word centred y 1400, Inter ~72 px, words arrive small grey #a3a3a3 then ink #2b2b2b; key words bold 1.2-1.42x. One hero object at a time y 200-1200 with big soft shadow; thin 3 px wires; new object every 2-4 s; everything drifts.
- Orange #f26a1b only for CTA. No gradient, no glow, no photos. Quiet bed + auto sfx.

## product-launch-promo  [voice/audio only or script | 9:16 60 fps | cutout: no | faceless]
- Headline IS the narration: top, Inter 700 80 px from y 280, words rise from blur. One hero word per sentence punches to ~200 px orange #F26B1D then shrinks home. UI card under it (y 640-1540, 900 wide) assembles: fly, link, roll, gauge, order, cursor, ring, scan, bits.
- Ground flips light #F8F4F2 / graphite #2C2C2E every 1-2 sentences via rounded-tile sweep; same ground = tile dissolve. 3D camera always drifting. Logo + name at top.

## feature-news-reel  [voice/audio only or script | 9:16 | cutout: no | faceless]
- White 6000x6000 canvas; camera flies between areas; product window rebuilt, cursor does setup, step rail, counters, charts, receipts. Narration black type at top, each word darkens as said. No music by default; whooshes on flights, ticks.

## faceless-broll-reel  [b-roll/screen clip + words, optional narration | 9:16 30 fps | cutout: no | faceless]
- Listicle: hook, 3-5 numbered items on a 2.5 s beat (title 2-3 words, one plain line, scrolling page card, sideways push .36 s with blur), glass panel end. Desk: monitor + laptop drawn in code over blurred footage, three vertical clips, terminal typing.
- Inter Tight 500/800, one word in white bar tilted 2 deg, DM Mono, orange #ff6a1f. Music bed-upbeat 96 BPM, 12 dB under voice.

## narrated-motion-graphics  [voice/audio only or script | 16:9 default, 9:16 | cutout: no | faceless]
- Loud: pure black, dot field, corner read-outs, huge condensed caps stretch in, highlighter-box caption, neon accent #c8ff1f + #ff2bd6, comet draws/cuts/splatters, smear/glitch/flood changes, event every .3-.5 s, many sfx.
- Soft: warm paper with slow pools of colour, words blur in and ARE the type, one sans family, glass cards, blur dissolve / white bloom, change every .7-1.5 s, ambient bed.
- One hero per scene filling 60-80% width. Every spoken word readable on screen.

## saas-product-demo  [voice/audio only, script or screen recording | 16:9 default, 9:16 ad | cutout: no | faceless]
- Teaser 25-50 s: pain hook (heard and counted, dead-air counter) > slot-reel reveal "Meet X" (cards accelerate to streaks, world sweep) > one claim per feature beat over moving UI (claim one side, UI other) > payoff > end card with CTA >= 2.5 s.
- Real UI rebuilt; camera states with heavy S-curves .55-.65 s; claims rise word by word through masks. Music silent in hook, bed -19 LUFS, lift on reveal.

## youtube-split-captions  [talking video | 16:9 | cutout: no]
- Speaker centred on face, wide 1.18x / tight 1.34x alternating on every jump cut, static holds. Return from b-roll settles 1.09x>1 in .45 s.
- Key phrase only, split both sides of face at eye level (top y 372): lead Inter Tight 500 italic 46 px over keyword 800 up to 104 px; left group ends 60 px before face, right starts 60 px after. Words .12 s opacity, 8 px blur, 10 px rise. Numbers count up orange. Never on b-roll.
- 3-4 burns; roadmap card; typed chapter card "01 ..." DM Mono. Body calmer. Music 12 dB under (intro only).

## youtube-hook-intro  [talking video | 16:9 | cutout: no]
- 15-40 s from the strongest lines. Speaker pushed in 1.10-1.20 and slid 5-10% away from words. Word column left 1040 top 180 860x580, Inter Tight 500/800 88 px, one word per block in a white bar tilted -2 deg. Words rise 16 px from 8 px blur .3 s.
- Spoken numbers count at 170-250 px with label + orange rule. 2-3 b-roll cards 1120x630 with orange trace, slide .5 s. Every cut inside a .5 s camera move. Music -29 LUFS.

## flower-collage-intro  [talking video 10-30 s | 16:9 (+ 9:16 before/after) | cutout: YES]
- Three worlds rotate every ~2 s, never twice in a row: footage graded navy with natural speaker, cream paper collage with orange flowers + B&W sticker cutout in stop motion (threes), dark navy graphic with orange horizon glow.
- Plain Poppins 500 64-118 px + one huge italic keyword 196-480 px gradient; League Gothic giant caps behind head. Changes: blurred push .34 s or burn (max 5). Navy #080c1a, orange #ff6a1f, cream #fbe6d2. Music .3 bed-steady.

## youtube-full-edit  [talking video or screen recording | 16:9 | cutout: no]
- Mostly cutting. Graphics only for a named source or an explained system: one board of scenes floats over the footage and the camera flies between them, or calm liquid glass figures beside the speaker (columns x 80-760 / 1180-1860, chest band y 840-980).
- Montserrat 40-46 px + italic accent #FF8A3D 58-72 px. inUp .6 s / outUp .4 s. Push-in 1.08-1.10 on the point. No burned-in captions (ship .srt). No music.

## youtube-broll-edit  [talking video + screens/clips | 16:9 | cutout: no]
- Person 70-85% of time. Cutaways 4-15 s full frame when something is named: browser frame over blurred footage with zoom, highlight, circle; click demo, screen change, count up. Side moments 2-5 s in the column beside the face, camera slides speaker (x .045, s 1.08).
- Whoosh into cutaways. No music. .srt.

## youtube-simple-cuts  [talking video | 16:9 | cutout: no]
- Person full frame always. False starts and dead air out, punch-in 1.08 / 1.0 alternating at jump cuts, one slow push 1.06 per section, soft blur dissolve at topic change. Receipts and comment cards only when there is real material. No music, no burned captions; .srt + chapters.
