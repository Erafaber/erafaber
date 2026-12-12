// Differences between two canonical world states (the JSON strings canonicalJson(snapshot())
// produces, or the parsed objects). Engine-neutral: no imports, also loaded in the browser page.
//
// diffStates(a, b, { max }) → { equal, count, first, diffs: [{ path, a, b }] }
// Paths look like `units[3].sim.goal.x`; for arrays of objects with an `id` the path names it
// (`units[3 id=u17]`), so a reader can find the entity. Arrays and objects are walked in order,
// so `first` is the first difference in the canonical serialisation (sorted keys).

const show = (v) => {
  if (v === undefined) return 'missing';
  const s = typeof v === 'number' ? `${v}` : JSON.stringify(v);
  return s.length > 160 ? `${s.slice(0, 157)}...` : s;
};

export function diffStates(a, b, { max = 20 } = {}) {
  const A = typeof a === 'string' ? JSON.parse(a) : a;
  const B = typeof b === 'string' ? JSON.parse(b) : b;
  const diffs = [];
  let count = 0;
  const add = (path, x, y) => { count++; if (diffs.length < max) diffs.push({ path: path || '(root)', a: show(x), b: show(y) }); };
  const walk = (x, y, path) => {
    if (x === y) return;
    const tx = Array.isArray(x) ? 'array' : x === null ? 'null' : typeof x;
    const ty = Array.isArray(y) ? 'array' : y === null ? 'null' : typeof y;
    if (tx !== ty || (tx !== 'object' && tx !== 'array')) {
      // numbers: equal values already returned above; NaN never appears in canonical JSON
      add(path, x, y);
      return;
    }
    if (tx === 'array') {
      if (x.length !== y.length) add(`${path}.length`, x.length, y.length);
      for (let i = 0; i < Math.min(x.length, y.length); i++) {
        const id = x[i] && typeof x[i] === 'object' && 'id' in x[i] ? ` id=${x[i].id}` : '';
        walk(x[i], y[i], `${path}[${i}${id}]`);
      }
      return;
    }
    const keys = [...new Set([...Object.keys(x), ...Object.keys(y)])].sort();
    for (const k of keys) walk(x[k], y[k], path ? `${path}.${k}` : k);
  };
  walk(A, B, '');
  return { equal: count === 0, count, first: diffs[0] || null, diffs };
}

/** One line for a report: "path: a -> b (and N more)". */
export function describeDiff(d) {
  if (d.equal) return 'no difference';
  return `${d.first.path}: ${d.first.a} -> ${d.first.b}${d.count > 1 ? ` (and ${d.count - 1} more differing fields)` : ''}`;
}
