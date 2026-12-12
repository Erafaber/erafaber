// Storage backends for the world save. The interface is:
//   read()          -> string | null   (null when nothing is stored)
//   write(text)     -> void            (atomic: readers never see a partial save)
//   backup(suffix)  -> void            (moves the current save aside to <name><suffix>;
//                                       afterwards read() returns null; no-op if nothing stored)
//
// fileStorage is the only place in the simulation's dependency graph that may
// import Node modules. It is imported by server/index.js and by tests only;
// the simulation itself receives a storage object and never imports this file,
// so the simulation modules load unchanged in a browser.

import fs from 'node:fs';
import path from 'node:path';

export function fileStorage(file) {
  return {
    read() {
      try {
        return fs.readFileSync(file, 'utf8');
      } catch (err) {
        if (err && err.code === 'ENOENT') return null;
        throw err;
      }
    },
    write(text) {
      fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
      const tmp = `${file}.tmp-${process.pid}`;
      fs.writeFileSync(tmp, text);
      fs.renameSync(tmp, file); // atomic on POSIX; replaces the old file
    },
    backup(suffix) {
      try {
        fs.renameSync(file, `${file}${suffix}`);
      } catch (err) {
        if (err && err.code === 'ENOENT') return;
        throw err;
      }
    },
  };
}

// In-memory storage for tests and browsers. `backups` maps suffix -> text.
export function memoryStorage(initial = null) {
  let text = initial;
  const backups = {};
  return {
    read() { return text; },
    write(t) { text = String(t); },
    backup(suffix) {
      if (text === null) return;
      backups[suffix] = text;
      text = null;
    },
    backups,
  };
}
