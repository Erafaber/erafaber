import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { Emitter } from '../server/emitter.js';

test('on/emit calls listeners in registration order with all arguments', () => {
  const e = new Emitter();
  const calls = [];
  e.on('x', (...a) => calls.push(['a', ...a]));
  e.on('x', (...a) => calls.push(['b', ...a]));
  assert.equal(e.emit('x', 1, 2), true);
  assert.deepEqual(calls, [['a', 1, 2], ['b', 1, 2]]);
});

test('emit returns false with no listeners', () => {
  const e = new Emitter();
  assert.equal(e.emit('nothing'), false);
  e.on('x', () => {});
  e.off('x', () => {});
  assert.equal(e.emit('y'), false);
});

test('off removes a listener and emit then returns false', () => {
  const e = new Emitter();
  let n = 0;
  const f = () => { n++; };
  e.on('x', f);
  e.emit('x');
  e.off('x', f);
  assert.equal(e.emit('x'), false);
  assert.equal(n, 1);
  e.off('x', f); // removing again is harmless
});

test('once fires once, and off(original fn) cancels it', () => {
  const e = new Emitter();
  let n = 0;
  e.once('x', () => { n++; });
  e.emit('x'); e.emit('x');
  assert.equal(n, 1);
  const f = () => { n += 10; };
  e.once('y', f);
  e.off('y', f);
  assert.equal(e.emit('y'), false);
  assert.equal(n, 1);
});

test('listeners added or removed during emit do not affect that dispatch', () => {
  const e = new Emitter();
  const calls = [];
  const late = () => calls.push('late');
  const b = () => calls.push('b');
  e.on('x', () => { calls.push('a'); e.off('x', b); e.on('x', late); });
  e.on('x', b);
  e.emit('x');
  assert.deepEqual(calls, ['a', 'b']);
  e.emit('x');
  assert.deepEqual(calls, ['a', 'b', 'a', 'late']);
});

test('same behaviour as node:events for a mixed scenario', () => {
  const script = (em) => {
    const log = [];
    const a = (v) => log.push('a' + v);
    em.on('e', a);
    em.once('e', (v) => log.push('o' + v));
    em.on('e', (v) => log.push('c' + v));
    log.push(em.emit('e', 1));
    em.off('e', a);
    log.push(em.emit('e', 2));
    log.push(em.emit('none'));
    return log;
  };
  assert.deepEqual(script(new Emitter()), script(new EventEmitter()));
});

test('subclassing works, this is the emitter, setMaxListeners is a no-op', () => {
  class Thing extends Emitter { constructor() { super(); this.setMaxListeners(50); } }
  const t = new Thing();
  let self;
  t.on('x', function () { self = this; });
  t.emit('x');
  assert.equal(self, t);
  assert.equal(t.listenerCount('x'), 1);
  t.removeAllListeners('x');
  assert.equal(t.listenerCount('x'), 0);
});

test('on rejects non-functions', () => {
  assert.throws(() => new Emitter().on('x', 5), TypeError);
});
