// A storage in a folder (Node): {get, put, delete, list(prefix)} of texts and bytes by name, as back.js asks for it, and a node of the chain (src/past.js). A put is written beside, given to the disk and then takes the name's place, so a name holds what was written before or after, whole.
import fs from 'node:fs/promises';
import path from 'node:path';

const NAME = /^[a-z0-9]+(\/[a-z0-9-]+)?$/;
export class FileStore {
  #dir;
  constructor(dir) { this.#dir = dir; }
  /** A text's file ends in .txt, that of bytes in .bin. */
  #file(name, end) { if (!NAME.test(name)) throw new Error('no name of this storage: ' + name); return path.join(this.#dir, name.replace('/', '-') + end); }
  async get(name) {
    for (const end of ['.txt', '.bin']) { try { const b = await fs.readFile(this.#file(name, end)); return end === '.txt' ? b.toString('utf8') : new Uint8Array(b); } catch (e) { if (e.code !== 'ENOENT') throw e; } }
    return undefined;
  }
  async put(name, value) {
    const file = this.#file(name, typeof value === 'string' ? '.txt' : '.bin'); await fs.mkdir(this.#dir, { recursive: true });
    const f = await fs.open(file + '.part', 'w'); try { await f.writeFile(value); await f.sync(); } finally { await f.close(); }
    await fs.rename(file + '.part', file); const d = await fs.open(this.#dir, 'r'); try { await d.sync(); } catch { /* not everywhere */ } finally { await d.close(); }
  }
  async delete(name) { for (const end of ['.txt', '.bin']) await fs.rm(this.#file(name, end), { force: true }); }
  async list(prefix) { let all = []; try { all = await fs.readdir(this.#dir); } catch (e) { if (e.code !== 'ENOENT') throw e; } return all.filter((x) => /\.(txt|bin)$/.test(x)).map((x) => x.slice(0, -4).replace('-', '/')).filter((x) => x.startsWith(prefix)).sort(); }
}
