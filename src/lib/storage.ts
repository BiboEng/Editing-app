// Where files live. The rest of the app only knows this interface, so moving to S3, R2 or similar means adding one
// class here and naming it in STORAGE_DRIVER.
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { copyFile, mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, normalize, sep } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { env } from "./env";

export class TooBig extends Error {
  constructor() {
    super("too big");
    this.name = "TooBig";
  }
}

export interface Storage {
  /** Save a stream under a key. Stops and cleans up once it is larger than `max` bytes. */
  save(key: string, body: ReadableStream<Uint8Array>, max: number): Promise<number>;
  /** Save a file that is already on this machine. */
  put(key: string, path: string): Promise<number>;
  text(key: string, value: string): Promise<void>;
  /** A path ffmpeg can open. A cloud driver downloads to a temporary file here. */
  local(key: string): Promise<string>;
  size(key: string): Promise<number | null>;
  read(key: string, range?: { start: number; end: number }): Promise<ReadableStream<Uint8Array>>;
  remove(key: string): Promise<void>;
}

class LocalStorage implements Storage {
  constructor(private readonly root: string) {}
  private path(key: string) {
    const p = normalize(join(this.root, key));
    if (!/^[\w./-]+$/.test(key) || !p.startsWith(normalize(this.root) + sep)) throw new Error("bad storage key");
    return p;
  }
  async save(key: string, body: ReadableStream<Uint8Array>, max: number) {
    const to = this.path(key),
      part = `${to}.part`;
    let n = 0;
    await mkdir(dirname(to), { recursive: true });
    const meter = new Transform({
      transform(c: Buffer, _e, cb) {
        n += c.length;
        cb(n > max ? new TooBig() : null, c);
      },
    });
    try {
      await pipeline(Readable.fromWeb(body as never), meter, createWriteStream(part));
      await rename(part, to);
      return n;
    } catch (e) {
      await rm(part, { force: true });
      throw e;
    }
  }
  async put(key: string, path: string) {
    const to = this.path(key);
    await mkdir(dirname(to), { recursive: true });
    await copyFile(path, `${to}.part`);
    await rename(`${to}.part`, to);
    return (await stat(to)).size;
  }
  async text(key: string, value: string) {
    const to = this.path(key);
    await mkdir(dirname(to), { recursive: true });
    await writeFile(`${to}.part`, value);
    await rename(`${to}.part`, to);
  }
  async local(key: string) {
    const p = this.path(key);
    if (!existsSync(p)) throw new Error("file is gone");
    return p;
  }
  async size(key: string) {
    try {
      return (await stat(this.path(key))).size;
    } catch {
      return null;
    }
  }
  async read(key: string, range?: { start: number; end: number }) {
    return Readable.toWeb(createReadStream(this.path(key), range)) as unknown as ReadableStream<Uint8Array>;
  }
  async remove(key: string) {
    await rm(this.path(key), { force: true, recursive: true });
  }
}

function open(): Storage {
  if (env.storage === "local") return new LocalStorage(join(env.dataDir, "files"));
  throw new Error(`STORAGE_DRIVER=${env.storage} is not built yet. Add a class for it in src/lib/storage.ts.`);
}
export const storage = open();
