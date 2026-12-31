// The numbers and texts of the game (game/rules.js, their one home): the digest of each table, so that none changes unseen; what numbers.mjs makes of them (numbers.json, lands-numbers.js, game-rules.js) is made of the
// tables as they are now, and says the same as they do in the scale of the programs; and the integer maths of the programs beside the floats of the game that ran before the chain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as RULES from '../game/rules.js';
import { GAME_RULES_FILE, LAND_NUMBERS_FILE, NUMBERS_FILE, countDown, fromD, gameNumbers } from '../game/numbers.mjs';
import { compile, run } from '../src/box.js';
import { asked } from './tape.js';

const { CONFIG, HARVEST, INNER, LAND_COLORS, MATERIALS, NEEDS, NODES, RAID, RECIPES, STATIONS, STORAGE, TICK_DT, UNITS, WEAPONS, WORLD_SIZE } = RULES;
/** The order of the needs in the programs' lists. */
const NEED = ['hunger', 'thirst', 'energy'];
const NUM = JSON.parse(fs.readFileSync(NUMBERS_FILE, 'utf8')), D = NUM.scale.pos;
const digest = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);

// ---------------------------------------------------------------- nothing changes unseen
/**
 * Each table of rules.js, by the digest of its JSON, the order of its fields too (what is made of them is compared as text). They are those of the game that ran before the chain, table by table, but for CLAIM.EVERY_S, which
 * was 600: no wait between two new lands (the maintainer, 2026-12-30). Whoever changes a number on purpose writes the new digest here, in the same change as its reason in NOTES.md.
 */
const TABLES = {
  AWAY: '8a39cefdc48eb439', BUILDING: '95508089ad862fcd', CLAIM: '3c4219b50e26784c', CONFIG: '762c6a7816d07e41', CRATER_PLOT: '6b51d431df5d7f14', DEFENCE: '48a8fd854903a9d4',
  EMPTY_CRATER: '1f6884b55d91bed8', EMPTY_PLOT: 'b969af6af2061d37', ERAS: 'cc637433d66391f1', FOOD_WARN_MIN: '39fa9ec190eee7b6', HARVEST: 'cec0e4ba82a048da', INNER: 'b16f51a04a8b7adb',
  INSTRUCTIONS: '0b179955bd75cfc6', LAND_COLORS: 'fcba8261649cb9fb', MARKET: 'a0c98629e99a7667', MATERIALS: '76d578fd163b6d4a', MAX_ITEM: '3bb78535cc9555ff', MAX_TOP: '8761d39aa87ebf4f',
  NAMES: 'b913ca3391ab62a0', NEEDS: '745c6332b99b0351', NEED_KINDS: 'bfde79004966f55a', NODES: 'd8147dd79e55d356', NOTES: 'cf2818388fcd4cb7', NOTICE_S: 'bf784f1016225497',
  NOTICE_TEXTS: 'e5202876bffe8487', ORIGINS: 'd4463bebc53d9fc0', PART: '3edfb8e995bb5bb0', PART_MATERIALS: '6814faf055575a9f', RAID: '6f8f90db2880e2f0', RECIPES: '4e1fa91f228bc9bb',
  SCATTER: '279868c68cbd80fb', SHAPES: 'a22f43f1fccc71b9', START: '164ab7a92f7e6288', STATIONS: 'd8928b76fb834b8a', STOCKPILE_MOVE: '423d7122e680e2d1', STORAGE: 'af4b0e36310ffca4',
  STRENGTH: '3573828e0c84ee14', TEXT_MAX: '7464bf5855dc31ef', TICK_DT: '14be4b45f18e0d8c', TOOLS: '346b796db9fd5f87', TRUCE: '81eda112c198ea2d', UNITS: 'fec1450dca2ed93f',
  UNIT_NAMES: '09b6ca0ed3f83576', UNTRUSTED: 'b555afdc54c9880e', WEAPONS: 'd8c9cb0bfe6008bd', WILD: 'a4b81ce1814b9052', WORLD_SIZE: 'eb3be230bbd2844b',
};
/** The files made of them, but for the comments. */
const MADE = { 'game-rules.js': '177d50d1d4768e54', 'lands-numbers.js': '6ead508039522be3', 'numbers.json': '310b80be6e562613' };
const code = (file) => fs.readFileSync(file, 'utf8').replace(/^\/\/.*\n/gm, '');

test('every table of rules.js is the one it was, none more and none less: a number, a text or their order changed is a digest changed', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(RULES).map(([k, v]) => [k, digest(JSON.stringify(v))]).sort()), Object.fromEntries(Object.entries(TABLES).sort()));
  // and JSON has a word for all they hold: nothing in them is left out of a digest
  const plain = (v, at) => { assert.ok(v === null || ['boolean', 'string'].includes(typeof v) || (typeof v === 'number' && Number.isFinite(v) && !Object.is(v, -0)) || (typeof v === 'object' && [Array.prototype, Object.prototype].includes(Object.getPrototypeOf(v))), `${at}: ${String(v)}`); if (v && typeof v === 'object') for (const k of Reflect.ownKeys(v)) if (!(Array.isArray(v) && k === 'length')) plain(v[k], `${at}.${String(k)}`); };
  for (const [k, v] of Object.entries(RULES)) plain(v, k);
  assert.equal(LAND_COLORS.length, CONFIG.GRID ** 2 - 1, 'a banner for each land');
});

test('the files made of rules.js are the ones they were: what a World is founded on', () => {
  assert.deepEqual(Object.fromEntries([GAME_RULES_FILE, LAND_NUMBERS_FILE, NUMBERS_FILE].map((f) => [path.basename(f), digest(code(f))])), MADE);
});

test('numbers.mjs --check passes on the files as they are, and finds a number changed in rules.js alone and one changed in each of the files made of it', () => {
  const from = path.dirname(fileURLToPath(new URL('../game/rules.js', import.meta.url))), files = ['rules.js', 'numbers.mjs', 'numbers.json', 'lands-numbers.js', 'game-rules.js'];
  const check = (dir) => { const r = spawnSync(process.execPath, [path.join(dir, 'numbers.mjs'), '--check'], { encoding: 'utf8', timeout: 60000 }); return [r.status, r.stdout.trim().split('\n').map((l) => l.split(' is ')[0] + (l.includes(' is not ') ? ' is not' : ' is')).sort()]; };
  assert.deepEqual(check(from), [0, ['numbers.json is']]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-numbers-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    const lay = () => { for (const f of files) fs.copyFileSync(path.join(from, f), path.join(dir, f)); }, change = (f, a, b) => { lay(); const t = fs.readFileSync(path.join(dir, f), 'utf8'); assert.equal(t.split(a).length, 2, `${f}: ${a}`); fs.writeFileSync(path.join(dir, f), t.replace(a, b)); return check(dir); };
    lay(); assert.deepEqual(check(dir), [0, ['numbers.json is']]);
    assert.deepEqual(change('rules.js', 'AGGRO: 8, ', 'AGGRO: 9, '), [1, ['game-rules.js is not', 'numbers.json is not']]);
    assert.deepEqual(change('numbers.json', '"aggro": 80000', '"aggro": 80001'), [1, ['numbers.json is not']]);
    assert.deepEqual(change('lands-numbers.js', 'LAND_NUMBERS = Object.freeze({"build":{"cell":5000', 'LAND_NUMBERS = Object.freeze({"build":{"cell":5001'), [1, ['lands-numbers.js is not', 'numbers.json is']]);
    assert.deepEqual(change('game-rules.js', '"foodWarn":60', '"foodWarn":61'), [1, ['game-rules.js is not', 'numbers.json is']]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- what the programs read says what rules.js says
test('the numbers the programs read are those of rules.js in their scale: units, weapons, reaches, the World', () => {
  assert.deepEqual(gameNumbers(), NUM);
  for (const k of ['settler', 'animal', 'ballista']) {
    assert.equal(NUM.units[k].hp, UNITS[k].hp * NUM.scale.hp);
    assert.equal(NUM.units[k].step * CONFIG.TICK_HZ, UNITS[k].speed * D);
    assert.equal(NUM.units[k].r, UNITS[k].radius * D);
    assert.equal(NUM.units[k].carry, UNITS[k].carry);
  }
  WEAPONS.forEach((w, i) => {
    assert.equal(NUM.atk[i].dmg, w.damage * NUM.scale.hp);
    assert.equal(NUM.atk[i].rng, w.range * D);
    assert.equal(NUM.atk[i].spd * CONFIG.TICK_HZ, w.speed * D);
    assert.equal(NUM.atk[i].cd, countDown(w.cooldownS));
  });
  assert.equal(NUM.atk[4].dmg, UNITS.ballista.attack.damage * NUM.scale.hp);
  assert.equal(NUM.atk[3].cd, countDown(UNITS.animal.attack.cooldownS));
  // the ticks are those of a float that counts down: a cooldown of 1.0 s lasts 11 ticks of 0.1 s, not 10
  assert.equal(NUM.atk[1].cd, 11);
  assert.equal(NUM.world.size, WORLD_SIZE * D);
  assert.equal(NUM.nav.cell, CONFIG.NAV_CELL * D);
  assert.equal(NUM.near.reach, RAID.REACH * D);
  assert.equal(NUM.aggro, UNITS.AGGRO * D);
  for (const [t, s] of Object.entries(STATIONS)) assert.equal(NUM.stations[t].hp, s.hp * NUM.scale.hp);
});

test('and of work and needs: how fast a need falls, when it is seen to, a harvest, a recipe, what grows again and when', () => {
  NEED.forEach((n, j) => {
    assert.equal(fromD(NUM.need.dec[j][0]), NEEDS[n].decayPerS * 1 * TICK_DT, n + ' decay');
    assert.equal(fromD(NUM.need.dec[j][1]), NEEDS[n].decayPerS * NEEDS.WORK_MULT * TICK_DT, n + ' decay at work');
    assert.equal(fromD(NUM.need.seek[j]), NEEDS[n].seekAt);
    assert.equal(fromD(NUM.need.ab[j]), NEEDS[n].abroadAt);
  });
  assert.equal(fromD(NUM.need.low), NEEDS.LOW_AT);
  assert.equal(fromD(NUM.need.food), NEEDS.hunger.perFood);
  assert.equal(fromD(NUM.need.until), INNER.eatUntil);
  assert.equal(fromD(NUM.need.wake), NEEDS.energy.wakeAt);
  assert.equal(fromD(NUM.need.bed), NEEDS.energy.bedRecoverPerS * TICK_DT);
  assert.equal(fromD(NUM.need.zero[1]), NEEDS.thirst.zeroDamagePerS * TICK_DT);
  assert.deepEqual(NUM.need.order, INNER.careOrder.map((n) => NEED.indexOf(n)));
  assert.equal(NUM.need.retry, countDown(INNER.careRetryS));
  assert.equal(NUM.need.hold, countDown(INNER.orderHoldS), 'an order holds care in ticks');
  for (const [k, u] of Object.entries(UNITS).filter(([, v]) => v && v.hp)) {
    assert.equal(fromD(NUM.units[k].hd), u.hp);
    assert.equal(NUM.units[k].sj[0], Math.round(u.speed * TICK_DT * D), k + ' a step with no need low');
    assert.equal(NUM.units[k].sj[1], Math.round(u.speed * NEEDS.LOW_SPEED * TICK_DT * D), k + ' a step with one need low');
  }
  WEAPONS.forEach((w, i) => assert.equal(NUM.atk[i].cj[1], countDown(w.cooldownS / NEEDS.LOW_WORK), 'a cooldown with one need low'));
  for (const [t, n] of Object.entries(NODES)) {
    assert.deepEqual([NUM.nt[t].a, NUM.nt[t].g, NUM.nt[t].tl, NUM.nt[t].wa], [n.amount, n.gives || '', n.tool, !!n.water], t);
    assert.equal(NUM.nt[t].rg, n.regrowS > 0 ? countDown(n.regrowS) : 0, t + ' grows again in ticks');
  }
  [0, 1, 2].forEach((d) => assert.equal(fromD(NUM.hv.iv[d]), HARVEST.BASE_INTERVAL_S / (1 + HARVEST.FASTER * d), 'a harvest ' + d + ' tools above'));
  assert.equal(fromD(NUM.hv.inc[0]), TICK_DT);
  for (const [k, r] of Object.entries(RECIPES)) assert.deepEqual(NUM.rec[k], { i: r.in, o: r.out, s: r.station || '' }, k);
  for (const [k, m] of Object.entries(MATERIALS)) assert.deepEqual(NUM.mat[k], [m.tier, m.tool || 0, m.weapon || 0], k);
  assert.deepEqual(NUM.store, { base: STORAGE.BASE, crate: STORAGE.PER_CRATE });
  assert.deepEqual(NUM.loot, { drop: UNITS.DEATH_DROP * 1000, pick: INNER.lootPick * D, ttl: countDown(UNITS.LOOT_TTL_S) });
  assert.equal(NUM.craftMax, INNER.craftMax);
});

// ---------------------------------------------------------------- the programs' own maths
/** The functions of a program by these names, out of its text, and an entry that maps `call` over a list. */
function maths(program, names, call) {
  const text = fs.readFileSync(new URL(`../game/${program}.era`, import.meta.url), 'utf8');
  const fns = names.map((n) => { const m = text.match(new RegExp(`^fn ${n}\\(.*(?:\\}|\\{\\n(?:[^}\\n].*\\n|\\n)*\\})$`, 'm')); assert.ok(m, `${program}: ${n}`); return m[0]; });
  const c = compile(`${fns.join('\n')}\nfn main(x) { let out = []; for q in x { push(out, ${call}); } return out; }`, 6); assert.ok(c.ok, `${program}: ${c.text}`);
  return (list) => { const out = []; for (let i = 0; i < list.length; i += 500) { const r = run(c.program, JSON.stringify(list.slice(i, i + 500)), { version: 6, fuel: 1e7 }); assert.equal(r.ending, 0, `${program}: ${r.text}`); out.push(...JSON.parse(r.result)); } return out; };
}
const programsWith = (name) => fs.readdirSync(new URL('../game/', import.meta.url)).filter((f) => f.endsWith('.era') && new RegExp(`^fn ${name}\\(`, 'm').test(fs.readFileSync(new URL('../game/' + f, import.meta.url), 'utf8'))).map((f) => f.slice(0, -4));

test('the square root of every program that has one is the floor of the true one, and a distance made with it is below the float one by less than a unit of the scale', () => {
  const ns = []; for (let i = 0; i < 2000; i++) ns.push(i);
  let x = 12345; for (let i = 0; i < 3000; i++) { x = (x * 1103515245 + 12345) % 2147483648; ns.push((x * 3469) % 7372800000000); }
  for (const k of [1, 2, 3, 99, 100, 101, 9999, 10000, 2715290]) ns.push(k * k - 1, k * k, k * k + 1);
  const exact = (n) => { let s = Math.floor(Math.sqrt(n)); while (s * s > n) s--; while ((s + 1) * (s + 1) <= n) s++; return s; };
  const all = programsWith('isqrt'); assert.ok(all.includes('land') && all.length >= 3, all.join(' '));
  const apart = []; for (let i = 0; i < ns.length; i += 7) apart.push([(ns[i] % 1920000) - 960000, (ns[(i + 3) % ns.length] % 1920000) - 960000]);
  const floats = asked('dhypot', apart.map(([dx, dz]) => [dx / D, dz / D]));
  for (const program of all) {
    const root = maths(program, ['isqrt'], 'isqrt(q)');
    root(ns).forEach((v, i) => { if (v !== exact(ns[i])) assert.fail(`${program}: isqrt ${ns[i]} is ${v}`); });
    root(apart.map(([dx, dz]) => dx * dx + dz * dz)).forEach((v, i) => { const less = floats[i] * D - v; assert.ok(less >= -1e-6 && less < 1, `${program}: distance ${apart[i]}`); });
  }
});

test('the cosine and the sine of a part\'s turn, of every program that has them, are within 3e-8 of the float ones and exact at a right angle; a division rounds to the nearest', () => {
  const md = []; for (let a = -720000; a <= 720000; a += 997) md.push(a);
  for (const a of [0, 90000, 180000, 270000, 360000, -90000, 44999, 45000, 45001, 89999, 1, 359999, 12345]) md.push(a);
  const floats = asked('cosSinDeg', md.map((a) => a / 1000)), all = programsWith('turned').filter((p) => p !== 'land'); assert.ok(all.length >= 5, all.join(' '));
  for (const program of all) maths(program, ['rdiv', 'turned'], 'turned(q)')(md).forEach(([c, s], i) => {
    const e = floats[i]; assert.ok(Math.abs(c / 1e8 - e.c) < 3e-8 && Math.abs(s / 1e8 - e.s) < 3e-8, `${program}: ${md[i]}`);
    if (md[i] % 90000 === 0) assert.deepEqual([c / 1e8, s / 1e8], [e.c, e.s], `${program}: exact at ${md[i]}`);
  });
  const ds = [[7, 2], [-7, 2], [5, 3], [-5, 3], [1, 2], [-1, 2], [0, 5], [123456789, 1000], [-123456789, 1000]], near = ds.map(([a, b]) => Math.sign(a) * Math.round(Math.abs(a) / b));
  for (const program of programsWith('rdiv')) assert.deepEqual(maths(program, ['rdiv'], 'rdiv(q[0], q[1])')(ds), near, program);
});
