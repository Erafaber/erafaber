// What chain-page.mjs asks of what lib/chain-page-probe.mjs found in a World of the chain, of the same play in the game (lib/chain-page-game.mjs), and of the random plays. The game's rules, tools and recipes come from
// blockchain/game/rules.js and the recordings (blockchain/test/tape.js), the list of what may differ from blockchain/game/differences.js; the thresholds are here.
import { TOOLS } from '../../../blockchain/game/rules.js';
import { given } from '../../../blockchain/test/tape.js';
import { DIFFERENCES, SAID } from '../../../blockchain/game/differences.js';
import { RENAME, TRUCE } from './chain-page-input.mjs';
import { PLAYERS } from './chain-page-play.mjs';
import { WAIT } from './chain-page-probe.mjs';

const BLOCKS = 90, COMPARED = 300;       // blocks of the play, and of a player's page beside the state, at least
const REFUSED = 65;                      // calls refused in the play, each of another kind, at least
const MEMORY = 20000;                    // characters of what the page keeps, at most (game/README.md)
const EVENTS = ['destroyed', 'hit', 'join', 'kill', 'leave', 'notice', 'raid', 'truce'], MESSAGES = ['welcome', 'state', 'plot', 'nodes', 'hp', 'land', 'market', 'chain'];
/** Words no player should read, looked for outside what is quoted from the call: keys, programs, 1/10,000 of a unit, codes, the interpreter's and JavaScript's words. */
const BARE = [/\bchain\.\w/, /\b(land|works|build|claims|market|plans|wild|world|terrain)\.era\b/, /[0-9a-f]{16}/, /\b\d{5,}\b/, /\b(fuel|reason|ending|code|line|field|key|entry|program|interpreter|register|digest|nonce|record)s? ?\d/i, /\bfuel\b|\bticks?\b|\bnull\b|undefined|NaN|\[object|\bTypeError\b|\bstack\b/];
const KEPT = [/^weapon must be "", "" or null$/];   // the game's own sentence, which names null as a value of the call
/** What may differ in fields and kinds, by the line of differences.js that says so: path => is it that. */
const FIELD_LINES = { secret: (path) => path === 'welcome.you.aiSecret' };
/** What only the chain has or what is said in SPEC.md of messages: the message `chain`; who has no land watches (you.plotId and land are null); a `moves` entry names only the needs that changed. */
const SPEC_SAYS = { always: ['state.moves[][6]'], kinds: { 'welcome.land': 'null', 'welcome.you.plotId': 'null' }, only: /^chain(\.|$)/ };

const quoted = (t) => t.replace(/\(got .*?\)(?=$|;)/s, '').replace(/"[^"]*"/g, '""');
/** A refusal without what the two Worlds have each of its own: ids, numbers, lists of goods. */
const plain = (t) => quoted(t).replace(/\b(offer|st|[a-z])\d+(\.\d+)?\b/g, '#').replace(/-?\d+(\.\d+)*/g, '#').replace(/# [a-z_]+(, # [a-z_]+)+/g, '# goods');
const pattern = (text) => new RegExp('^' + text.split('...').map((s) => s.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')).join('.*') + '$', 's');
const always = (e) => Object.keys(e.fields).filter((f) => e.fields[f] === (e.kinds.object || 0));
/** Where the rules of two Worlds part: ['TRUCE.OFFLINE_S', ...]. */
function apart(a, b, path = '') { if (a === b) return []; if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return [path.slice(1)]; return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => apart(a[k], b[k], `${path}.${k}`)); }

/** The fields and kinds of all messages and answers beside the game's: what is not the same and no line excuses. */
export function shapesApart(here, game, lines = new Set()) {
  const bad = []; for (const path of [...new Set([...Object.keys(here), ...Object.keys(game)])].sort()) {
    const a = here[path], b = game[path], line = Object.keys(FIELD_LINES).find((id) => FIELD_LINES[id](path)); if (SPEC_SAYS.only.test(path)) continue; if (!a || !b) { bad.push([path, a ? 'only on the chain' : 'only in the game']); continue; }
    const ka = Object.keys(a.kinds).filter((k) => k !== SPEC_SAYS.kinds[path]).sort().join(), kb = Object.keys(b.kinds).sort().join(); if (ka !== kb) { if (line) lines.add(line); else bad.push([path, ka, kb]); }
    const missing = SPEC_SAYS.always.includes(path) ? [] : [...always(b).filter((f) => !always(a).includes(f)), ...always(a).filter((f) => !always(b).includes(f))]; if (missing.length) bad.push([path, 'not always there on both sides: ' + missing]);
    // a value in other units would be a thousand or ten thousand times as large
    if (b.kinds.number && a.top > 50 * Math.max(1, b.top)) bad.push([path, `up to ${a.top}`, `up to ${b.top}`]);
  }
  return bad;
}

export function pageChecks(r, p, g) {
  r.ok('the play of four players goes to its end on the chain', !p.stopped, p.stopped || ''); r.equal('faults: of the seat, a refused turn, an order the node\'s queue refuses, the turn not first', p.faults, []);
  r.atLeast('blocks of the play', p.blocks, BLOCKS); r.ok('both nodes end on the same head', p.same, p.head);
  // ---- calls and answers
  const names = (log) => [...new Set(log.filter((l) => l.ok).map((l) => l.name))].sort(), wanted = [...TOOLS.map((t) => t.name), ...given('commands').map((c) => '/' + c)].sort();
  r.equal('tools', TOOLS.length, 23); r.equal('tools and commands of the old game that were not taken on the chain at least once', wanted.filter((n) => !names(p.log).includes(n)), []); r.equal('the same in the game', wanted.filter((n) => !names(g.log).includes(n)), []); r.ok('all four claim a land by the join command', p.log.filter((l) => l.step === 'join' && l.ok).length === PLAYERS, p.log.filter((l) => l.step === 'join').map((l) => l.error));
  r.equal('calls answered twice, or never', [p.twice, p.late], [[], []]);
  const at = (step) => p.log.find((l) => l.step === step) || {}, many = p.pieces.filter(([, i, n]) => i === p.roles?.A && n > 3);
  r.equal('what reads, dry runs and what the head refuses are answered with no block', p.log.filter((l) => l.blocks > 0 && (/^(get_|list_|market_list)/.test(l.name) || /dry/.test(l.step) || /^(refused|no land|not begun|too soon)/.test(l.step))).map((l) => l.step), []);
  r.ok('70 parts go in several blocks, one answer after the last; a small call goes beside', many.length >= 2 && many.reduce((n, x) => n + x[2], 0) === 70 && at('many parts').ok && at('beside many parts').blocks < at('many parts').blocks + 1, { answered: at('many parts').blocks, pieces: many });
  // ---- the messages
  r.equal('the page made of the messages alone is the state read anew, after every block, for each player', p.fresh, []); r.atLeast('pages compared so', p.freshPages, COMPARED);
  r.equal('and what the keys say themselves (units, goods, stations, parts)', p.raw, []); r.atLeast('lands compared with their keys', p.compared, COMPARED);
  r.equal('a page at the node that only takes the blocks is told the same, letter by letter', p.follow, []); r.atMost('characters the page keeps of its own', p.memory, MEMORY);
  const kinds = Object.keys(p.shapes).filter((k) => !/[.[]/.test(k)); r.equal('messages and events of SPEC.md that were not sent', [...MESSAGES, ...EVENTS.map((e) => 'event ' + e)].filter((k) => !kinds.includes(k)), []);
  r.ok('a page that missed a block and one that comes back get a new welcome', p.welcomes >= 2 * PLAYERS + 2, p.welcomes); r.ok('notices go to their own player alone', p.notices.length > 0 && p.notices.every(([, own]) => own), p.notices);
  r.equal('events beside what changed in their block: a death told once, no more destroyed than is gone, truces, goods raided', p.events, []); r.atLeast('events looked at so', p.told, 40); r.atLeast('goods raided, compared with the stock', p.raided, 1);
  const dismissed = p.log.filter((l) => l.ok && /dismiss/.test(l.name)).length; r.ok('units that left with no word of their death are the dismissed ones, for every player', dismissed > 0 && p.left.every((l) => l.length === dismissed), [dismissed, p.left]);
  // ---- beside the game
  r.ok('the same play goes to its end in the game', !!g.roles, g.stopped || ''); const lines = new Set(); r.equal('fields and kinds of all messages and answers that are not the game\'s, but for the list of differences', shapesApart(p.shapes, g.shapes, lines).slice(0, 8), []); r.atLeast('fields compared', Object.keys(g.shapes).length, 300);
  r.ok('the lines of the list that were needed are there', [...lines, 'rules', 'unknown', 'rename'].every((id) => DIFFERENCES.some((d) => d.id === id)), [...lines]);
  r.equal('rules of `welcome` and of get_rules that are not the old game\'s (line "rules")', [apart(p.rules.welcome, given('rules')), apart(p.rules.answer.rules, g.rules.answer.rules)], [['TRUCE.OFFLINE_S'], ['TRUCE.OFFLINE_S']]); r.equal('the notes of get_rules by name', Object.keys(p.rules.answer.notes), Object.keys(g.rules.answer.notes));
  const steps = new Map(g.log.map((l) => [l.step, l])), both = p.log.filter((l) => steps.has(l.step) && !/^(both at once|pillar|gather again|attack a unit|raid$|home)/.test(l.step));
  r.equal('calls that one takes and the other refuses', both.filter((l) => l.ok !== steps.get(l.step).ok).map((l) => [l.step, l.error, steps.get(l.step).error]), []);
  const one = ['cancel', 'accept'].map((k) => at('both at once: ' + k)); r.ok('an offer cancelled and accepted in the same block: one of the two has it, and the other is told so in words', one.filter((l) => l.ok).length === 1 && one.some((l) => /accepted|cancelled/.test(l.error || '')), one.map((l) => l.error));
  // ---- the refusals
  const no = p.log.filter((l) => !l.ok), kindsOf = new Set(no.map((l) => l.step)); r.atLeast('refusals of different kinds', kindsOf.size, REFUSED);
  r.equal('refusals that show a key, a program, 1/10,000, a code or the machine\'s words', no.filter((l) => typeof l.error !== 'string' || l.error.length < 8 || (!KEPT.some((k) => k.test(quoted(l.error))) && BARE.some((b) => b.test(quoted(l.error))))).map((l) => [l.step, l.error]), []);
  const said = both.filter((l) => !l.ok && !steps.get(l.step).ok); r.equal('refusals in words that are neither the game\'s nor a line of the list', said.filter((l) => { const e = steps.get(l.step).error; return plain(l.error) !== plain(e) && !SAID.some((s) => pattern(s.game).test(e) && pattern(s.chain).test(l.error)); }).map((l) => [l.step, l.error, steps.get(l.step).error]), []); r.atLeast('refusals compared with the game\'s', said.length, REFUSED - 12);
  const says = (step, re) => r.ok(`"${step}" says what it is`, !at(step).ok && re.test(at(step).error || ''), at(step).error || 'taken');
  says('no land: get_land', /hold no land in the World yet/); says('not begun: craft', /being prepared/); says('too soon: join', new RegExp(`once in ${RENAME} s: try again in \\d+ s$`)); says('too soon: set_land_info', /try again in \d+ s$/); says('refused: no such command', /^Unknown command\.$/); says('refused: raid in truce', /in truce/);
  says('fault: held', new RegExp(`^No block has held your order for ${WAIT} s\\. It may still be applied`)); r.equal('an order no block takes has its answer after so many blocks of a second', at('fault: held').blocks, WAIT); says('fault: dropped', /was not applied and will not be/); says('fault: missed', /may have been applied/); r.ok('and the next call is taken', at('after the faults').ok, at('after the faults').error || '');
  // ---- the words of other players
  const tools = p.marks.filter((m) => !m.tool.startsWith('/')), seen = (tool, path) => tools.some((m) => m.tool === tool && m.path.startsWith(path) && m.marked); r.equal('words of other players in a tool\'s answer or a refusal that are not marked, or hold controls', tools.filter((m) => !m.marked || !m.plain).slice(0, 5), []);
  const places = (l) => [...new Set(l.filter((m) => !m.tool.startsWith('/')).map((m) => `${m.tool}${m.path}`))].sort(); r.equal('places where the game shows them marked and the chain does not show them', places(g.marks).filter((x) => !places(p.marks).includes(x)), []);
  r.ok('names of players, lands and blueprints, buyers, sellers and authors are among them', seen('get_world', '.lands[].owner') && seen('get_world', '.lands[].name') && seen('get_land', '.blueprints[].author') && seen('list_blueprints', '[].name') && seen('market_list', '.offers[].sellerName') && seen('market_list', '.offers[].to'), places(p.marks));
  r.ok('no notice holds another player\'s words', p.notices.every(([i, , text]) => !/zq\dx/.test(text) || text.includes(`zq${i}x`)), p.notices); r.metric('truceBlocks', TRUCE);
}

/** Random Worlds (blockchain/test/lands-seat.js, lands-beside.js), other seeds than that folder's tests. */
export function playChecks(r, plays) {
  const seats = plays.filter((p) => p.kind === 'seats'), beside = plays.filter((p) => p.kind === 'beside'), sum = (l, k) => l.reduce((n, p) => n + (p[k] || 0), 0);
  r.equal('random Worlds of several seats, orders lost, late and dropped, blocks missed, branches left: what goes wrong', seats.filter((p) => p.error).map((p) => [p.seed, p.error.slice(0, 300)]), []); r.ok('each of their calls is answered once', sum(seats, 'answers') === sum(seats, 'calls') && sum(seats, 'calls') > 20 * seats.length, [sum(seats, 'answers'), sum(seats, 'calls')]); r.atLeast('branches left in them', sum(seats, 'branches'), seats.length / 2);
  r.equal('random calls to the game and the chain: what differs and no line of the list excuses', beside.filter((p) => p.bad.length).map((p) => [p.seed, p.bad[0]]), []); r.atLeast('calls compared', sum(beside, 'calls'), 10 * beside.length); r.metric('plays', { besideCalls: sum(beside, 'calls'), branches: sum(seats, 'branches'), calls: sum(seats, 'calls'), worlds: plays.length });
}
