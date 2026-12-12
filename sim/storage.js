// Portable storage backend (no Node imports): usable in Node and browsers.
// Interface: read() -> string|null, write(text), backup(suffix). See server/storage.js for fileStorage.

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
