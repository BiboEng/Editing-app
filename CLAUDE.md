# Reels site

A website that edits videos in 31 styles. People upload a clip, answer a few questions in a chat, pick a style and get an MP4. The README explains how it works, the settings and **what is tested and what is not**. Keep its "Where things stand" section true after every change.

@AGENTS.md

## Commands

```
npm start               the site and the worker on http://localhost:3000 (needs OPENROUTER_API_KEY in .env)
npm run practice        the same without a key: a stand-in replies, data lives in data/practice
npx tsc --noEmit        types
npm test                unit tests, about 10 s
npm run test:e2e        browser tests. They use the last build, so run `npm run build` first
npm run backup          a checked copy of the database and files into backups/ (or a folder you name)
npx prettier --write <files>
```

Quick browser tests, under a minute: `npx playwright test files.spec.ts look.spec.ts safety.spec.ts`.
Real renders, minutes: `make.spec.ts` (the whole journey; `E2E_CLIP=tests/media/short.mp4` makes it much shorter) and `renders.spec.ts` (use `-g` to pick one).

To run two test stacks at once, give each its own `E2E_PORT`, `FAKE_AI_PORT` and `E2E_DIR`. Render in only one of them: a render uses every core and makes other tests time out. Never build while a site is running from `.next`: set `SITE_BUILD_DIR=.tmp/next` for the build and the tests instead, and put `tsconfig.json` and `next-env.d.ts` back afterwards, because the build rewrites them.

## Rules that must hold

- **The site never runs Claude Code.** The AI writes a JSON plan (`src/engine/plan.ts`), code checks it, repairs it and renders it.
- **Plans point at word numbers, never at times.** `src/engine/film.ts` turns them into frames.
- **Nothing invented on screen.** Numbers and key words must have been said. `planProblems` in `src/ai/draft.ts` asks the AI to fix a plan, `repair` fixes what is left, so one bad scene never fails a video.
- **Figures need a source.** A chart or number graphic only shows figures that were said, however small. Lines on cards are checked word by word (`honest` in `src/ai/draft.ts`).
- **Whole sentences.** `wholeSentences` mends the cuts of a first plan. It never runs on a change, where somebody may want a sentence cut.
- **A reply says only what happened.** `changePlan` compares the finished film before and after (`effect`). No difference means no new version and no used-up change.
- **Their own music is `plan.music.asset`** and `brief.music`. That file is heard, never shown, never joined and never priced: use `mainAssets`, not `roundAssets`, for anything about picture, speech or cost.
- **New files go last in `video.assetIds`,** so word numbers in older versions stay right.
- **Every joined file is seen.** `unseen` and `showAll` run only on the first plan, so a change can still take a clip out.
- **AI calls go through `ask()` in `src/ai/openrouter.ts`**, on the server only. It retries bad JSON and logs the cost. Model names come from `.env`.
- **Renders run in the worker** (`src/worker/`), never in a request.
- **The credit ledger only adds rows.** Hold, charge and return each have a unique key (`src/lib/credits.ts`). Never update or delete a row.
- **People only see their own things.** Every lookup includes the user id. The browser gets only what `src/lib/view.ts` returns.
- **Never fake a result.** Practice mode must say so on every page.

## Styles

- A style is a folder in `templates/`: `style.json` (strict, see `src/engine/styles.ts`), `style.css`, `style.js`. Shared parts are in `templates/_kit/`. Rules and measurements for each style are in `docs/style-specs.md`.
- Every frame depends only on its time: no timers, no `requestAnimationFrame`, no random numbers without the seeded `K.rng`. There is no GSAP.
- Don't reuse class names from the inside of the kit's graphics. It broke layouts several times, and a unit test now catches it.
- Look before you trust: `npx tsx scripts/qa/styles.ts <id> --shapes 9:16,1:1,16:9` draws stills, `npx tsx scripts/qa/full.ts <id> --clip file.mp4` renders and measures one.
- Gallery pictures are `public/previews/<id>.jpg`, films `<id>.mp4` (`npm run previews -- <id>`). Use only the sample footage in `samples/`, which was drawn for this project.

## Look and words

- Light grey to very light blue, dark grey text. Blue (`--color-signal`) is for main buttons and focus only. Colours are in `src/app/globals.css`.
- Plain words, no editing terms: "words on screen", not "captions track". Errors say what happened and what to do.
- The sidebar comes from `src/config/nav.ts`.

## This machine

- Windows with Smart App Control on, which blocks little-known programs. Use release builds and never turn it off.
- `reels-edit/` is a reference copy of the original skills. It is git-ignored: read it, don't change it. Anything taken from it, or from anywhere else, needs a line in `NOTICE.md`.
- Temporary files go in `.tmp/`. Never commit `.env` or `data/`.
