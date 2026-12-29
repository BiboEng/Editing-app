# Reels site

**Turn a raw clip into a finished short video.** Upload it, answer a few questions in a chat, pick one of 31 styles and get an MP4 in three shapes.

<p align="center">
  <img src="docs/images/styles.webp" width="864" alt="Four of the styles playing side by side: dreamy landscapes, museum posters, paper cutouts and gradient backdrop">
</p>

- **31 styles**, from podcast clips to paper cutouts, each laid out for 9:16, 1:1 and 16:9.
- **Ask for changes in plain words**, such as "make the captions bigger". Earlier versions stay.
- **The AI plans, code edits.** The AI only writes a small plan, and the server checks it before anything is drawn.
- **Speech, faces and cutouts run on your own machine.** Online AI models write the plan and, when needed, look at the footage.

The styles are new templates written after [reels-edit](https://github.com/ryansimmpson/reels-edit) by Ryan Simpson (MIT). Nothing here runs Claude Code: the AI writes a small JSON plan, the server checks it, and code turns it into a video.

## Start it

You need [Node 22.19 or newer](https://nodejs.org), [ffmpeg](https://ffmpeg.org) and an [OpenRouter key](https://openrouter.ai/keys).

```
npm start
```

The first run takes a few minutes. It installs the packages, writes `.env`, downloads the video browser and three models (about 700 MB), prepares the database and builds the site. After that it starts in seconds. Put your key in `.env` on the line `OPENROUTER_API_KEY=`, start again, and open <http://localhost:3000>.

**No key yet?** `npm run practice` opens the same site with a stand-in instead of the AI. It follows fixed rules and understands nothing, so its questions and edits are only good for trying the site, but the videos are really made. Every page says "Practice mode", and its accounts and videos stay apart in `data/practice`.

`npm run dev` does the same as `npm start` with live reload. `npm run setup` prepares everything and stops.

**ffmpeg on Windows with Smart App Control:** use a release build such as [gyan.dev's](https://www.gyan.dev/ffmpeg/builds/). Nightly builds are blocked because few people have run them.

## How a video is made

```
upload > ffprobe > words with times > faces, pauses, footage > questions > style
       > AI writes the plan (JSON) > check and repair > cut > cut out the person
       > lay out > mix the sound > draw > join > check the file > MP4
```

- **The plan** (`src/engine/plan.ts`) is the only thing the AI controls. It holds cuts, scenes, captions, words, colours, graphics and sound. It points at spoken words by number, never at times, so it stays right when the cut changes. Anything that is not in the format is refused, and a number can only appear on screen if somebody said it.
- **A change** such as "make the captions bigger" edits that plan and renders again. Earlier versions stay. If the finished video would be the same as before, the site says so and nothing is used up.
- **Your own music:** upload a song with the video, or later, and say it is the background music. It is levelled, plays quietly under the voice and repeats if it is short. Only use music you have the rights to: apps may mute or block a video over it.
- **Three shapes** come from the same plan. Each style lays itself out again for 9:16, 1:1 and 16:9, keeping the face and the captions inside the frame.
- **Speech, faces and cutouts** run on your own machine: Parakeet (words, 25 European languages), YuNet (faces) and MODNet (removing backgrounds, on the processor or on a Windows graphics card). No Apple software is needed.
- **AI** goes through OpenRouter, only from the server: Claude Haiku 5.5 for questions, plans and changes, Gemini 3.1 Flash-Lite when somebody has to look at the footage. Change the names in `.env`.
- **Renders** run in a separate worker with a queue in the database. Closing the page changes nothing. If the worker stops halfway, the job starts again, and if a video fails the credits go back.

## The 31 styles

| Style | In reels-edit | Takes | First shape | Cutout |
|---|---|---|---|---|
| Best moments reel | `long-video-to-reels` | talking video | 9:16 | no |
| Big word and app cards | `big-word-app-cards` | talking video | 9:16 | no |
| Chrome serif | `chrome-serif-text` | talking video | 9:16 | yes |
| Dark spotlight | `dark-spotlight-text` | talking video | 9:16 | yes |
| Demo board | `demo-board-shorts` | talking video | 9:16 | no |
| Giant text behind you | `giant-text-behind-head` | talking video | 9:16 | yes |
| Glass graphics | `glass-ui-graphics` | talking video | 9:16 | yes |
| Glowing keywords | `glowing-keywords` | talking video | 9:16 | yes |
| Gradient backdrop | `gradient-backdrop-explainer` | talking video | 9:16 | yes |
| Numbered list | `numbered-list-overlay` | talking video | 9:16 | no |
| Paper pop-out | `paper-pop-out` | talking video | 9:16 | yes |
| Scrapbook collage | `scrapbook-collage` | talking video | 9:16 | yes |
| Split-screen whiteboard | `split-screen-whiteboard` | talking video | 9:16 | no |
| Stacked words | `stacked-word-captions` | talking video | 9:16 | yes |
| Video on top | `video-on-top-reaction` | talking video | 9:16 | no |
| Podcast clip | `podcast-clip-styles` | talking video | 16:9 | no |
| B-roll list | `faceless-broll-reel` | talking video, audio only, screen recording | 9:16 | no |
| Clean grey explainer | `clean-grey-explainer` | talking video, audio only, screen recording | 9:16 | no |
| Dreamy landscapes | `dreamy-landscape-explainer` | talking video, audio only, screen recording | 9:16 | no |
| Feature news | `feature-news-reel` | talking video, audio only, screen recording | 9:16 | no |
| Moving type | `narrated-motion-graphics` | talking video, audio only, screen recording | 16:9 | no |
| Museum posters | `museum-poster-reel` | talking video, audio only, screen recording | 9:16 | no |
| Paper cutouts | `paper-cutout-explainer` | talking video, audio only, screen recording | 9:16 | no |
| Product demo | `saas-product-demo` | talking video, audio only, screen recording | 16:9 | no |
| Product launch | `product-launch-promo` | talking video, audio only, screen recording | 9:16 | no |
| Flower collage | `flower-collage-intro` | talking video | 16:9 | yes |
| Full YouTube edit | `youtube-full-edit` | talking video, screen recording | 16:9 | no |
| Hook intro | `youtube-hook-intro` | talking video | 16:9 | no |
| Simple cuts | `youtube-simple-cuts` | talking video | 16:9 | no |
| Split captions | `youtube-split-captions` | talking video | 16:9 | no |
| Talk with cutaways | `youtube-broll-edit` | talking video | 16:9 | no |

"Cutout" means the person is separated from the background, which is the slowest step. A style that works from a voice also takes a talking video, using only its sound, and silent footage, for which the AI writes short lines to put on screen.

**Where they run.** All 31 run on Windows, where they were tested. Nothing in them is tied to Windows: on Linux the cutouts use the processor instead of the graphics card. Two were rendered on Ubuntu 26.04 as a check, one of them with a cutout, and came out the same. The other 29 use the same code but were not rendered there.

## Settings

Everything is in `.env`; `.env.example` explains each line. The ones you are most likely to change:

| Name | What it does | At first |
|---|---|---|
| `OPENROUTER_API_KEY` | Questions, plans and changes. Without it the site opens but can't edit | empty |
| `AI_PLAN_MODEL`, `AI_WATCH_MODEL` | Which models are used | Haiku 5.5, Gemini 3.1 Flash-Lite |
| `APP_URL` | The address people use. Sign-in checks it | `http://localhost:3000` |
| `SIGNUP_CREDITS`, `FREE_CHANGES` | Credits for new people, free changes per video | 10, 2 |
| `MAX_UPLOAD_SECONDS` | Longest file | 120 |
| `WORKER_CONCURRENCY`, `RENDER_WORKERS` | Videos at once, browser tabs per video | 1, 3 |

## Credits

One credit is one started minute of upload. Background music is not counted. Adding a clip to a finished video counts as a change, plus a credit for each minute that is new. The first two changes and the extra shapes are free, later changes cost one credit. Credits are held when a video starts, charged when it is finished and returned when it fails or is stopped. The ledger (`src/lib/credits.ts`) only ever adds rows, and each row has a key that can exist once, so nothing can be charged twice. There are no payments yet: "Buy credits" says "Coming soon".

## Backups and old files

`npm run backup` saves a checked copy of the database and every file in `backups/`, also while the site is running, and keeps the newest five. A copy on the same disk doesn't help when the laptop breaks, so save one elsewhere too: `npm run backup -- D:\Reels`. To go back to a copy: stop the site, move `data/app.db*` and `data/files` somewhere safe, and put the `app.db` and `files` from the copy in their place.

Uploads that were never sent stay for 7 days, so they are still there after a refresh, and are then removed. Nothing that was sent is ever removed by itself.

## Costs

`npm run costs` lists the AI cost and the render time of every video, with averages for each style, so you can set prices.

## Working on it

| Where | What |
|---|---|
| `src/config/nav.ts` | The sidebar. Add a line and a page to add a feature |
| `templates/<style>/` | One style: `style.json` (what it accepts), `style.css`, `style.js` (what moves) |
| `templates/_kit/` | What the styles share: camera, captions, graphics, fonts, sounds |
| `src/engine/` | Cutting, listening, cutouts, sound, drawing |
| `src/ai/` | Prompts, the plan's repair rules, OpenRouter |
| `src/lib/storage.ts` | Files, behind a small interface. Write a second class for S3 or R2 and pick it with `STORAGE_DRIVER` |
| `src/worker/` | The background worker |

**A new style** is a new folder in `templates/`. It shows up in the gallery by itself. Set `comingSoon` to a reason to show it greyed out.

```
npm test                 unit tests: credits, locks, plans, all 31 styles
npm run test:e2e         browser tests: the whole journey, bad files, privacy (needs npm run build once)
npm run previews         make the gallery films again
npx tsx scripts/qa/styles.ts all --shapes 9:16,1:1,16:9     look at every style in every shape
npx tsx scripts/qa/full.ts all --clip your-clip.mp4         render every style and measure the result
```

The browser tests use a stand-in for the AI, so they cost nothing. `E2E_REAL_AI=1 npm run test:e2e` uses your key.

## Putting it online

It needs a machine that stays on, not a serverless host: the worker runs for minutes and uses several processor cores. Start with 4 cores and 8 GB of memory.

1. Install Node, ffmpeg and the libraries Chrome needs (`npx puppeteer browsers install chrome-headless-shell --install-deps` on Debian or Ubuntu).
2. Set `APP_URL` to your https address and put the site behind a proxy such as Caddy or nginx. Allow uploads of 1 GB.
3. Run `npm start` under systemd or in a container, with `data/` on a disk that is backed up. It holds the database and every video.
4. Before strangers use it: add email confirmation and password reset (Better Auth supports both, but you need an email service), run the backup on a timer to another machine, move files to cloud storage when the disk fills up, and add a rule for deleting old projects.

SQLite is fine for one machine. For more than one, move to Postgres (Prisma supports it) and shared storage.

## Where things stand (28 December 2026)

**Tested and working**

- **The whole journey in a real browser**, with a stand-in for the AI: sign up, upload, questions, style, closing the page and coming back, the finished video in all three shapes, a change request, and downloads.
- Finished videos from a voice recording, from two files joined, from two files edited separately, and from a voice recording of 1:58.
- Finished videos from 4K footage and from a talking video of 1:58, which took about 4 minutes on a plugged-in 8-core laptop.
- Refusing long, broken and unsupported files, returning credits when a video fails, keeping people's files private, rate limits, keyboard and phone use.
- Every one of the 31 styles has made one real 15-second video on Windows, measured for size, length, loudness and caption timing (typically 20 to 55 ms from the voice). "Video on top" and "Product launch" had small fixes after that and were not rendered at full length again.
- Every style was laid out in 9:16, 1:1 and 16:9 and checked from still frames.
- On Ubuntu: two finished videos, one with a cutout. The cutout was still using a faulty mask at that point. It has been fixed since, and checked on Windows only.

- The first two real projects (a 44-second talk with `qwen/qwen3.7-flash`) showed a song that was never used, untrue replies, a sentence cut in half and made-up chart figures. Each of those is now a test in `tests/unit/honest.test.ts`. The same model was asked again with the same words: it used the song, kept whole sentences, and said no to something it can't do.
- After the cards were made larger, all 31 styles were drawn again in the three shapes and looked at.

**Not tested yet**

- **How good the real AI's edits are in general.** Only one talk has been tried, in a few styles, and only with `qwen/qwen3.7-flash`. The default models (Claude Haiku 5.5, Gemini 3.1 Flash-Lite) have not made a video yet.
- Songs with singing. One that comes along with a video may be heard as speech, unless the person says it is the music.

**Not finished**

- Gallery films: 10 of 31. The other 21 styles show a still picture made with the same template.
- Email confirmation, password reset and payments do not exist yet.

## Licences

See [NOTICE.md](NOTICE.md). Everything allows commercial use. One model, Parakeet, needs its credit to stay visible; the Settings page shows it.
