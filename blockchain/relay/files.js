// A storage in a folder (Node): {get, put, delete, list(prefix), lock} of texts and bytes by name, as back.js asks for it, and a node of the chain (src/past.js). A put is written beside, given to the disk and then takes the name's place, so a name holds what was written before or after, whole.
import fs from 'node:fs/promises';
import path from 'node:path';

const NAME = /^[a-z0-9]+(\/[a-z0-9-]+)?$/, HELD = new Set(); // the lock files of this process
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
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
  /** Takes the folder for this process alone, with a file `lock` that holds its number: () => gives it back; or an error in plain words. A lock whose process is there no more (it was killed) is taken over. */
  async lock() {
    await fs.mkdir(this.#dir, { recursive: true }); const file = path.join(await fs.realpath(this.#dir), 'lock');
    for (let k = 0; k < 3; k++) {
      if (!HELD.has(file)) {
        // (written beside and then named, both in one step: nobody reads a lock without its number)
        const mine = file + '.' + process.pid + '.' + globalThis.crypto.randomUUID(); await fs.writeFile(mine, String(process.pid));
        try { await fs.link(mine, file); HELD.add(file); return async () => { if (HELD.delete(file)) await fs.rm(file, { force: true }); }; } catch (e) { if (e.code !== 'EEXIST') throw e; } finally { await fs.rm(mine, { force: true }); }
      }
      let text = ''; try { text = await fs.readFile(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
      const pid = /^[1-9][0-9]{0,9}$/.test(text) ? Number(text) : 0;
      if (pid === 0 || HELD.has(file) || (pid !== process.pid && alive(pid))) throw new Error('this folder is used by another relay' + (pid === 0 ? '' : ' (the process ' + pid + ')') + ': two of them would write over each other. If there is none, delete the file ' + file);
      // taken away under another name first, and looked at there: it may be another's new one by now
      const old = file + '.old.' + globalThis.crypto.randomUUID(); try { await fs.rename(file, old); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
      if ((await fs.readFile(old, 'utf8')) !== text) await fs.link(old, file).catch(() => {});
      await fs.rm(old, { force: true });
    }
    throw new Error('this folder is being taken by another relay: ' + this.#dir);
  }
  async delete(name) { for (const end of ['.txt', '.bin']) await fs.rm(this.#file(name, end), { force: true }); }
  async list(prefix) { let all = []; try { all = await fs.readdir(this.#dir); } catch (e) { if (e.code !== 'ENOENT') throw e; } return all.filter((x) => /\.(txt|bin)$/.test(x)).map((x) => x.slice(0, -4).replace('-', '/')).filter((x) => x.startsWith(prefix)).sort(); }
}
