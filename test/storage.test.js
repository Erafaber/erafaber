import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileStorage, memoryStorage } from '../server/storage.js';

test('memoryStorage: read/write/backup', () => {
  const s = memoryStorage();
  assert.equal(s.read(), null);
  s.backup('.bak'); // nothing stored: no-op
  s.write('hello');
  assert.equal(s.read(), 'hello');
  s.write('world');
  assert.equal(s.read(), 'world');
  s.backup('.bak');
  assert.equal(s.read(), null);
  assert.equal(s.backups['.bak'], 'world');
  assert.equal(memoryStorage('init').read(), 'init');
});

test('fileStorage: missing file reads null, write creates directories atomically', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-storage-'));
  try {
    const file = path.join(dir, 'a', 'b', 'world.json');
    const s = fileStorage(file);
    assert.equal(s.read(), null);
    s.backup('.x'); // nothing stored: no-op, no throw
    s.write('{"a":1}');
    assert.equal(s.read(), '{"a":1}');
    s.write('{"a":2}');
    assert.equal(fs.readFileSync(file, 'utf8'), '{"a":2}');
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['world.json']); // no temp files left
    s.backup('.v1.bak');
    assert.equal(s.read(), null);
    assert.equal(fs.readFileSync(`${file}.v1.bak`, 'utf8'), '{"a":2}');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
