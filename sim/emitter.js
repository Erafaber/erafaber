// Minimal event emitter with the subset of node:events that the simulation uses.
// No imports, so it runs unchanged in a browser. Listeners are called in
// registration order; emit() iterates over a snapshot so listeners may add or
// remove listeners while an event is being dispatched.

export class Emitter {
  constructor() {
    this._events = new Map(); // event -> array of { fn, orig }
  }

  on(event, fn) {
    if (typeof fn !== 'function') throw new TypeError('listener must be a function');
    let list = this._events.get(event);
    if (!list) { list = []; this._events.set(event, list); }
    list.push({ fn, orig: fn });
    return this;
  }

  once(event, fn) {
    if (typeof fn !== 'function') throw new TypeError('listener must be a function');
    const self = this;
    const wrapper = function (...args) {
      self.off(event, wrapper);
      return fn.apply(this, args);
    };
    let list = this._events.get(event);
    if (!list) { list = []; this._events.set(event, list); }
    list.push({ fn: wrapper, orig: fn });
    return this;
  }

  // Removes the most recently added registration of fn (same as node:events).
  off(event, fn) {
    const list = this._events.get(event);
    if (!list) return this;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].fn === fn || list[i].orig === fn) {
        list.splice(i, 1);
        break;
      }
    }
    if (list.length === 0) this._events.delete(event);
    return this;
  }

  emit(event, ...args) {
    const list = this._events.get(event);
    if (!list || list.length === 0) return false;
    for (const l of list.slice()) l.fn.apply(this, args);
    return true;
  }

  listenerCount(event) {
    const list = this._events.get(event);
    return list ? list.length : 0;
  }

  removeAllListeners(event) {
    if (event === undefined) this._events.clear();
    else this._events.delete(event);
    return this;
  }

  // Kept for drop-in compatibility with node:events; there is no limit here.
  setMaxListeners() { return this; }
}

Emitter.prototype.addListener = Emitter.prototype.on;
Emitter.prototype.removeListener = Emitter.prototype.off;
