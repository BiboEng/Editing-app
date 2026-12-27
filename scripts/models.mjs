// Downloads the three models the editor runs on your own machine, once, into <DATA_DIR>/models.
// Resumes after a dropped connection and checks every file against a pinned checksum.
//
//   node scripts/models.mjs            download what is missing
//   node scripts/models.mjs --check    only say what is missing (exit code 1 if anything is)
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const HF = (repo, rev, file) => `https://huggingface.co/${repo}/resolve/${rev}/${file}`;
const PARAKEET = ["istupakov/parakeet-tdt-0.6b-v3-onnx", "14bad591109f9512ad41f964d38c55b3c5d4a67e"];

/** Every file is pinned to one revision. Licences: Parakeet CC-BY-4.0 (NVIDIA), MODNet Apache-2.0, YuNet MIT. */
export const MODELS = [
  {
    path: "parakeet/encoder.int8.onnx",
    url: HF(...PARAKEET, "encoder-model.int8.onnx"),
    size: 636386400,
    sha256: "9aae7296cc0207f48dab8f983a8a359ec21cf7bdc224d0e70af1a817681cc441",
  },
  {
    path: "parakeet/decoder_joint.int8.onnx",
    url: HF(...PARAKEET, "decoder_joint-model.int8.onnx"),
    size: 23543873,
    sha256: "4a4a463225c6fb65618ce2d26b4a38e825a372a170b7dcbc1cd23a3e6d6dc5b0",
  },
  {
    path: "parakeet/nemo128.onnx",
    url: HF(...PARAKEET, "nemo128.onnx"),
    size: 138778,
    sha256: "52a876971ab68a567d3654ae5790234601146ca2808381204e00fdc5b99a3c07",
  },
  { path: "parakeet/vocab.txt", url: HF(...PARAKEET, "vocab.txt"), size: 93939 },
  {
    path: "modnet/model.onnx",
    url: HF("Xenova/modnet", "fa2fa546052fba4c08921230a26cc69a333fca12", "onnx/model.onnx"),
    size: 25888640,
    sha256: "07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9",
  },
  {
    path: "yunet/face.onnx",
    url: HF(
      "opencv/face_detection_yunet",
      "3cc26e7f1014a5ee5d74a42acee58bafc9d0a310",
      "face_detection_yunet_2023mar.onnx",
    ),
    size: 232589,
    sha256: "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4",
  },
];

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const modelsDir = () =>
  process.env.MODELS_DIR
    ? resolve(process.env.MODELS_DIR)
    : join(resolve(ROOT, process.env.DATA_DIR || "./data"), "models");

const sizeOf = (p) => (existsSync(p) ? statSync(p).size : 0);
const mb = (n) => (n / 1e6).toFixed(0) + " MB";

export function missingModels(dir = modelsDir()) {
  return MODELS.filter((m) => sizeOf(join(dir, m.path)) !== m.size);
}

async function sha256(path) {
  const h = createHash("sha256");
  await pipeline(createReadStream(path), h);
  return h.digest("hex");
}

async function fetchTo(m, part, log) {
  const have = sizeOf(part);
  if (have === m.size) return;
  const res = await fetch(m.url, {
    headers: { "User-Agent": "reels-site-setup", ...(have ? { Range: `bytes=${have}-` } : {}) },
    signal: AbortSignal.timeout(30 * 60_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const append = have > 0 && res.status === 206;
  let done = append ? have : 0,
    shown = Date.now();
  const meter = new Transform({
    transform(chunk, _enc, cb) {
      done += chunk.length;
      if (Date.now() - shown > 5000) {
        shown = Date.now();
        log(`  ${m.path}: ${mb(done)} of ${mb(m.size)}`);
      }
      cb(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(res.body), meter, createWriteStream(part, { flags: append ? "a" : "w" }));
}

export async function ensureModels({ dir = modelsDir(), log = console.log } = {}) {
  const todo = missingModels(dir);
  if (!todo.length) return false;
  log(
    `Downloading ${todo.length} model file${todo.length > 1 ? "s" : ""} (${mb(todo.reduce((n, m) => n + m.size, 0))}), once.`,
  );
  for (const m of todo) {
    const out = join(dir, m.path),
      part = out + ".part";
    mkdirSync(dirname(out), { recursive: true });
    for (let attempt = 1; ; attempt++) {
      try {
        await fetchTo(m, part, log);
        if (sizeOf(part) === m.size) break;
        throw new Error(`got ${sizeOf(part)} of ${m.size} bytes`);
      } catch (e) {
        if (sizeOf(part) > m.size) unlinkSync(part);
        if (attempt >= 25) throw new Error(`Could not download ${m.path}: ${e.message}`);
        await new Promise((r) => setTimeout(r, Math.min(10_000, 500 * attempt)));
      }
    }
    if (m.sha256 && (await sha256(part)) !== m.sha256) {
      unlinkSync(part);
      throw new Error(`${m.path} does not match its checksum. Run this again.`);
    }
    renameSync(part, out);
    log(`  ${m.path} ready`);
  }
  return true;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--check")) {
    const miss = missingModels();
    console.log(miss.length ? "missing: " + miss.map((m) => m.path).join(", ") : "all models are here");
    process.exit(miss.length ? 1 : 0);
  }
  ensureModels()
    .then((did) => console.log(did ? "Models ready." : "Models were already here."))
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}
