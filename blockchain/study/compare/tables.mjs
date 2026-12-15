// node tables.mjs DIR [--full]: prints what run.mjs wrote to DIR, engine beside engine.
import fs from 'node:fs';
import path from 'node:path';
const dir = process.argv[2];
const full = process.argv.includes('--full');
const file = (e) => ['.json', '-heavy.json'].map((x) => path.join(dir, e + x)).find((f) => fs.existsSync(f));
const E = ['node', 'chromium', 'firefox'].filter(file);
const R = Object.fromEntries(E.map((e) => [e, JSON.parse(fs.readFileSync(file(e), 'utf8'))]));
for (const e of E) console.log(`${e}: ${R[e].engine}, load ${R[e].load}${R[e].failed ? ' FAILED ' + R[e].failed : ''}`);
const cut = (s, n = 150) => (full || String(s).length <= n ? String(s) : String(s).slice(0, n) + '...');
const n = (x) => (x >= 100 ? Math.round(x).toLocaleString('en-US') : x.toFixed(1));

for (const key of ['attacks', 'trade']) {
  if (!R[E[0]][key]) continue;
  console.log(`\n## ${key}\n| attack | candidate | case | ${E.join(' | ')} | same in all | fuel | ms (${E.join(' / ')}) | notes |\n|---|---|---|${E.map(() => '---').join('|')}|---|---|---|---|`);
  let same = 0, total = 0;
  R[E[0]][key].forEach((row, i) => {
    const rows = E.map((e) => (R[e][key] || [])[i]);
    const eq = rows.every((r) => r && r.digest === row.digest);
    total++; if (eq) same++;
    console.log(`| ${row.attack || 'trade'} | ${row.candidate} | ${row.name} | ${rows.map((r) => (r ? r.outcome : '-')).join(' | ')} | ${eq ? 'yes' : 'NO'} | ${rows.map((r) => (r ? r.fuel : '-')).filter((v, j, a) => a.indexOf(v) === j).join(' / ')} | ${rows.map((r) => (r ? (r.runMs !== undefined ? r.runMs : r.ms).toFixed(1) : '-')).join(' / ')} | ${cut(row.detail, 90)}${rows.some((r) => r && r.info) ? ' // ' + rows.map((r, j) => (r && r.info ? `${E[j]}: ${cut(r.info, full ? 9999 : 160)}` : '')).filter(Boolean).filter((v, j, a) => full || a.map((x) => x.replace(/^\w+: /, '')).indexOf(v.replace(/^\w+: /, '')) === j).join(' ;; ') : ''} |`);
  });
  console.log(`\n${same} of ${total} rows have the same digest (outcome, fuel, text) in ${E.length} engines`);
}
if (R[E[0]].worker) {
  console.log('\n## candidate C: depth limit at which the host stack ends before the box limit (2500), per shape');
  const names = Object.keys(R[E[0]].worker);
  console.log(`| shape | ${E.map((e) => `${e} page | ${e} worker`).join(' | ')} |\n|---|${E.map(() => '---|---').join('|')}|`);
  const page = (e) => { const row = (R[e].attacks || []).find((r) => r.attack === '07-host-stack'); const m = {}; if (row) for (const part of row.info.split('all: ')[1].split(', ')) { const k = part.lastIndexOf(' '); m[part.slice(0, k)] = part.slice(k + 1); } return m; };
  const P = Object.fromEntries(E.map((e) => [e, page(e)]));
  for (const s of names) console.log(`| ${s} | ${E.map((e) => `${P[e][s] ?? '-'} | ${R[e].worker.failed ? 'failed' : R[e].worker[s].units + (R[e].worker[s].kept !== 'too deep' ? ' (default limits: ' + R[e].worker[s].kept + ')' : '')}`).join(' | ')} |`);
}
if (R[E[0]].instances) { console.log('\n## candidate B: instances'); for (const e of E) console.log(e, JSON.stringify(R[e].instances)); }
if (R[E[0]].speed) {
  console.log(`\n## speed, same inputs (calls per second; fuel per call; fuel units per second)\n| measure | ${E.join(' | ')} |\n|---|${E.map(() => '---').join('|')}|`);
  const S0 = R[E[0]].speed;
  for (const k of Object.keys(S0.plain)) console.log(`| plain JavaScript ${k}: canonical text / JSON.stringify | ${E.map((e) => `${n(R[e].speed.plain[k].text)} / ${n(R[e].speed.plain[k].json)}`).join(' | ')} |`);
  for (const c of Object.keys(S0).filter((k) => k !== 'plain')) {
    for (const k of Object.keys(S0[c])) {
      if (k === 'p4') console.log(`| ${c} p4 runaway: fuel units/s | ${E.map((e) => n(R[e].speed[c].p4.fuelPerSecond)).join(' | ')} |`);
      else console.log(`| ${c} ${k} (fuel ${S0[c][k].fuel}, ${S0[c][k].outcome}${S0[c][k].sameAnswer ? ', same answer as plain JS' : ', ANSWER DIFFERS'}): calls/s; x slower than plain text / JSON; fuel/s | ${E.map((e) => { const x = R[e].speed[c][k], p = R[e].speed.plain[k]; return `${n(x.calls)}; ${n(p.text / x.calls)}x / ${n(p.json / x.calls)}x; ${n(x.fuelPerSecond)}`; }).join(' | ')} |`);
    }
  }
}
