# Notices

What this site is built from, who made it, and on what terms. Everything here allows commercial use.

## The styles

The 31 styles are new templates written for this site after **[reels-edit](https://github.com/ryansimmpson/reels-edit)** by Ryan Simpson and contributors, at commit `efac437`. MIT, text in [`licenses/reels-edit-MIT.txt`](licenses/reels-edit-MIT.txt).

These files come from that repo unchanged, or only converted to another format: the film burns, sound effects and music beds in `templates/_kit`, and the pictures in the `assets` folders of `dreamy-landscape-explainer`, `flower-collage-intro`, `museum-poster-reel` and `paper-cutout-explainer`. Its own notice says the sounds, burns, landscapes, paper and flowers were made in code or Blender, the dollar bill is public domain, and the other pictures were made with AI image tools and show nobody real.

## Models that run on your machine

| Model | Used for | Licence | From |
|---|---|---|---|
| Parakeet TDT 0.6B v3 | Speech to text with word times | **CC BY 4.0: credit is required** | NVIDIA. ONNX conversion by istupakov |
| MODNet | Removing backgrounds | Apache-2.0 | Zhanghan Ke and others. ONNX conversion by Xenova |
| YuNet | Finding faces | MIT | Shiqi Yu and others, OpenCV Zoo |

The credit for Parakeet: *Speech recognition by NVIDIA Parakeet TDT 0.6B v3, used under CC BY 4.0, converted to ONNX and quantised to 8 bits.* The site shows it on the Settings page. Keep it there if you change the design.

## Fonts

All under the SIL Open Font License 1.1, text in [`licenses/OFL-1.1.txt`](licenses/OFL-1.1.txt).

| Font | Copyright |
|---|---|
| Alex Brush | 2011 The Alex Brush Project Authors |
| Anton | 2020 The Anton Project Authors |
| Archivo, and the cuts EchoLead, EchoText and EchoHeavy made from it by reels-edit | 2020 The Archivo Project Authors |
| Bebas Neue | 2019 The Bebas Neue Project Authors |
| Bodoni Moda | 2020 The Bodoni Moda Project Authors |
| Caveat | 2014 The Caveat Project Authors |
| DM Mono | 2020 The DM Mono Project Authors |
| DM Serif Display | 2014-2017 Adobe Systems Incorporated, 2019 Google LLC |
| Fraunces | 2020 The Fraunces Project Authors |
| Geist, Geist Mono | 2024 The Geist Project Authors |
| Inter, Inter Tight | 2016 and 2022 The Inter Project Authors |
| JetBrains Mono | 2020 The JetBrains Mono Project Authors |
| Kaushan Script | 2011 Pablo Impallari, Igino Marini |
| League Gothic | 2020 The League Gothic Project Authors |
| Lora | 2011 The Lora Project Authors |
| Montserrat | 2011 The Montserrat Project Authors |
| Onest (the site itself) | 2021 The Onest Project Authors |
| Playfair Display | 2017 The Playfair Display Project Authors |
| Poppins | 2020 The Poppins Project Authors |
| Tinos | 2026 The Tinos Project Authors |

## Icons and logos

Icons are from [Lucide](https://lucide.dev) (ISC, with parts from Feather, MIT). Brand logos are from [Simple Icons](https://simpleicons.org) (CC0) and from reels-edit. Product names and logos belong to their owners. They appear only when someone names the product in their own video, and do not mean the owner has anything to do with this site.

## Main software

[HyperFrames](https://hyperframes.heygen.com) draws the videos (Apache-2.0), [FFmpeg](https://ffmpeg.org) cuts and joins them and is installed by you (LGPL or GPL, depending on the build). Next.js, React, Better Auth, ONNX Runtime, Zod, Tailwind CSS and better-sqlite3 are MIT; Prisma and Puppeteer are Apache-2.0. The styles do not use GSAP: motion comes from this site's own code in `templates/_kit`.

**H.264 and AAC**, the formats of the finished MP4, are covered by patents in some countries. Most small sites never need a licence for them, but check with a lawyer before you sell at scale.

## Sample content

The presenter, the planner app and the words in the gallery were drawn and written for this project. The presenter is not a real person. The stand-in footage is a slow move over the reels-edit landscapes. The voice in `tests/media` reads "The Fox and the Grapes" and is a [LibriVox](https://librivox.org) recording in the public domain (Aesop's Fables, Volume 1).
