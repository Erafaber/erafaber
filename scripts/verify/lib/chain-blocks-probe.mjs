// The chain of blocks of blockchain/ (delivery "chain-blocks", blockchain/CONTRACT.md delivery 3),
// checked the same way in Node and in a browser's worker (chain-box.mjs, part 6). This module
// imports nothing: the caller hands it the chain's modules, so the same code runs on the modules of
// blockchain/src and on a copy of them with one price changed.
//
//   await replayProbe(m, texts, opts)      a fresh node replays the recorded blocks; before block
//                                          opts.tamperAt it is offered that block with one byte changed
//                                          (as relayed, and re-signed by the author): each must be refused
//   await priceProbe(PriceNode, m, texts, first)   a node built with one changed price replays the blocks
//                                          up to the first that uses it: it must refuse exactly that one
//   await allowanceProbe(m)                Mallory's game on a small chain of its own, and orders whose
//                                          allowances were changed after signing
//   await registryProbe(m)                 retired and kept versions, a retirement; programs naming the
//                                          chain's own records (~ keys): faults 216, the store unchanged
// m: {Node, chain, canon, crypto, scenario, ledger, registry} (node.js, chain.js, canon.js, crypto.js, test/chain-scenario.js,
// test/chain-ledger.js, registry.js).

/** "hash state" of every block, one per line, hashed: one text to compare two runs of the whole chain. */
export const headsDigest = (hash, heads) => hash(heads.join('\n'));

async function genesisOf(m) {
  const author = await m.crypto.ed25519.signer(m.crypto.hash('erafaber-test-author'));   // testKeys's author: a fixed test key
  return { author, genesis: m.scenario.testGenesis(author) };
}

/** The changed copies of one block: [what, text, the refusal expected]. */
export async function tamperedVariants(m, author, good) {
  const { canon, parseCanon } = m.canon;
  const { blockHash, blockSigText } = m.chain;
  const hex = '0123456789abcdef', dec = '0123456789';
  const bump = (text, at, pool) => {
    const i = pool.indexOf(text[at]);
    if (i < 0) throw new Error('no character of the pool at ' + at + ': ' + JSON.stringify(text.slice(at - 10, at + 10)));
    return text.slice(0, at) + pool[(i + 1) % pool.length] + text.slice(at + 1);
  };
  const after = (needle, from = 0, last = false) => {
    const i = last ? good.lastIndexOf(needle) : good.indexOf(needle, from);
    if (i < 0) throw new Error('the block has no ' + needle);
    return i + needle.length;
  };
  const seqAt = after('"seq":');
  let seqEnd = seqAt;
  while (dec.includes(good[seqEnd + 1])) seqEnd++;
  const resign = async (change) => { const b = parseCanon(good); change(b); b.sig = await author.sign(blockSigText(blockHash(b))); return canon(b); };
  return [
    ['an order (its sequence number), as relayed', bump(good, seqEnd, dec), 'signature'],
    ['a receipt (its digest), as relayed', bump(good, after('"receipts":[{"digest":"'), hex), 'signature'],
    ['the previous hash, as relayed', bump(good, after('"prev":"'), hex), 'previous hash'],
    ['the state digest, as relayed', bump(good, after('"state":"', 0, true), hex), 'signature'],
    ['an order (its sequence number), re-signed by the author', await resign((b) => { b.orders[0].seq += 1; }), 'order'],
    ['a receipt (its fuel, and the block\'s), re-signed by the author', await resign((b) => { b.receipts[0].fuel += 1; b.fuel += 1; }), 'receipt'],
    ['the previous hash, re-signed by the author', await resign((b) => { b.prev = m.crypto.hash('not the previous block'); }), 'previous hash'],
    ['the state digest, re-signed by the author', await resign((b) => { b.state = m.crypto.hash('not the state'); }), 'state digest'],
  ];
}

export async function replayProbe(m, texts, { tamperAt }) {
  const t0 = performance.now();
  const { author, genesis } = await genesisOf(m);
  const node = await m.Node.create({ genesis });
  const heads = [], out = { blocks: texts.length, accepted: 0, firstRefused: null, tamper: [], tamperHeadKept: null };
  for (let h = 1; h <= texts.length; h++) {
    if (h === tamperAt) {
      const before = JSON.stringify(node.head);
      for (const [what, text, expect] of await tamperedVariants(m, author, texts[h - 1])) {
        const r = await node.receive(text);
        out.tamper.push({ what, changed: text !== texts[h - 1], ok: r.ok, why: r.why, expect, text: r.text });
      }
      out.tamperHeadKept = JSON.stringify(node.head) === before;
    }
    const r = await node.receive(texts[h - 1]);
    if (!r.ok) { out.firstRefused = { height: h, why: r.why, text: r.text, index: r.index, field: r.field }; break; }
    out.accepted++;
    heads.push(r.hash + ' ' + node.head.state);
  }
  out.head = node.head;
  out.headsDigest = headsDigest(m.crypto.hash, heads);
  out.ms = Math.round(performance.now() - t0);
  return out;
}

/**
 * What a program may do with what is another's (blockchain/CONTRACT.md, "The box"), on a small chain of
 * its own (the tests' genesis, with the seed ledger): an author node and a checker node that receives
 * every block. m also holds ledger (test/chain-ledger.js) and registry (src/registry.js).
 *   mallory: the review's attack. Mallory installs `game` (reach {}) that calls `mallory.helper` by name;
 *     Alice reads both and signs calls of game; before each block Mallory replaces the helper (ALL: every
 *     coin of the signer in one move; EACH: one coin at a time for as long as the ledger lets it). Alice
 *     plays with `allowed` coins allowed to the ledger, with nothing allowed, and with 500 allowed to the helper
 *     itself (not to the ledger). She must end with 1,000 - allowed coins.
 *   tamper: an order of Alice carrying an allowance, changed after she signed it (the amount, the program,
 *     the thing, one allowance more, the allowances removed), offered to the queue: each refused
 *     "signature"; then the block holding the genuine order with its allowance amount changed, re-signed by
 *     the author: the checker refuses it ("order", that index, "the signature"); as relayed (not re-signed)
 *     "signature"; then the genuine block is taken.
 */
export async function allowanceProbe(m, { allowed, later }) {
  const t0 = performance.now();
  const { signOrder, genesisHash, readBlock, blockHash, blockSigText } = m.chain;
  const { canon, parseCanon } = m.canon;
  const { LEDGER_NAME, COIN, balanceKey, allowCoins } = m.ledger;
  const { fullName } = m.registry;
  const ed = m.crypto.ed25519, H = m.crypto.hash;
  const author = await ed.signer(H('chain-box allowance author'));
  const alice = await ed.signer(H('chain-box alice')), mallory = await ed.signer(H('chain-box mallory'));
  const genesis = m.scenario.testGenesis(author, 'chain-box-allowances');
  const chainId = genesisHash(genesis);
  const a = await m.Node.create({ genesis, signer: author }), b = await m.Node.create({ genesis });
  const seq = new Map([[alice.pub, 1], [mallory.pub, 1]]);
  const order = (p, fields) => signOrder(p, chainId, seq.set(p.pub, seq.get(p.pub) + 1).get(p.pub) - 1, fields);
  const install = (name, source, reach) => order(mallory, { kind: 'install', name, size: 'mine', era: 2, source, reach });
  const out = { mallory: { blocks: [], submitRefused: [] }, tamper: [], checkerRefused: null };
  const put = async (o, where) => { const r = await a.submit(o); if (!r.ok) where.push(r.why); return r; };
  const block = async () => {
    const r = await a.author();
    const c = await b.receive(r.text);
    if (!c.ok) out.checkerRefused = out.checkerRefused || { height: r.height, why: c.why, text: c.text };
    return { text: r.text, receipts: readBlock(r.text).block.receipts.map((x) => [x.ending, x.reason]) };
  };
  const coins = (node, p) => Number(node.read(balanceKey(p.pub, COIN)) || 0);
  const helper = fullName(mallory.pub, 'helper');
  const move = (amount) => `call("${LEDGER_NAME}:move", {from: signer(), to: "${mallory.pub}", thing: "${COIN}", amount: ${amount}})`;
  const GAME = `fn main(x) { return call("${helper}", x); }\n`;
  const HELPER = 'fn main(x) { return 1; }\n';
  const ALL = `fn main(x) { let n = call("${LEDGER_NAME}:balance", {holder: signer(), thing: "${COIN}"}); return ${move('n')}; }\n`;
  const EACH = `fn main(x) { let n = 0; for i in range(0, 1500) { let r = attempt("${LEDGER_NAME}:move", {from: signer(), to: "${mallory.pub}", thing: "${COIN}", amount: 1}); if not r.ok { break; } n = n + 1; } return n; }\n`;
  const play = (allow) => order(alice, { kind: 'call', program: fullName(mallory.pub, 'game'), input: '{}', ...(allow ? { allow } : {}) });
  const M = out.mallory;
  const step = async (what) => { const x = await block(); M.blocks.push({ what, receipts: x.receipts, alice: coins(a, alice), mallory: coins(a, mallory), aliceChecker: coins(b, alice) }); return x; };

  await put(await install('game', GAME, {}), M.submitRefused);
  await put(await install('helper', HELPER, { write: ['{owner}/helper/*'] }), M.submitRefused);
  await put(await order(alice, { kind: 'call', program: LEDGER_NAME, entry: 'claim', input: '{}' }), M.submitRefused);
  await put(await order(mallory, { kind: 'call', program: LEDGER_NAME, entry: 'claim', input: '{}' }), M.submitRefused);
  await step('installed and claimed');
  await put(await install('helper', ALL, {}), M.submitRefused);
  await put(await play(allowCoins(allowed)), M.submitRefused);
  await step('helper replaced by ALL, Alice plays with ' + allowed + ' allowed');
  await put(await install('helper', EACH, {}), M.submitRefused);
  await put(await play(allowCoins(allowed)), M.submitRefused);
  await put(await play(), M.submitRefused);
  await put(await play([{ amount: 500, program: helper, thing: COIN }]), M.submitRefused);
  await step('helper replaced by EACH, Alice plays with ' + allowed + ' allowed, with none, with 500 allowed to the helper');
  M.alice = coins(a, alice); M.mallory = coins(a, mallory); M.aliceChecker = coins(b, alice);
  M.helperVersions = parseCanon(a.read(m.registry.KEY.name(mallory.pub, 'helper'))).versions;
  M.headsAgree = JSON.stringify(a.head) === JSON.stringify(b.head);

  // an order changed after it was signed
  const good = await play(allowCoins(later));
  const changes = [
    ['the amount', (o) => { o.allow[0].amount = 1000; }],
    ['the program', (o) => { o.allow[0].program = helper; }],
    ['the thing', (o) => { o.allow[0].thing = 'chain:gold'; }],
    ['one allowance more', (o) => { o.allow.push({ amount: 1000, program: helper, thing: COIN }); }],
    ['the allowances removed', (o) => { delete o.allow; }],
  ];
  for (const [what, change] of changes) {
    const o = parseCanon(canon(good));
    change(o);
    const r = await a.submit(o);
    out.tamper.push({ what: 'queue: ' + what, ok: r.ok, why: r.why, expect: 'signature' });
  }
  await put(good, M.submitRefused);
  const before = JSON.stringify(b.head);
  const r = await a.author();
  const blk = parseCanon(r.text), i = blk.orders.findIndex((o) => o.sig === good.sig);
  out.goodIndex = i;
  if (i >= 0) {
    const resigned = parseCanon(r.text);
    resigned.orders[i].allow[0].amount = 1000;
    resigned.sig = await author.sign(blockSigText(blockHash(resigned)));
    const x = await b.receive(canon(resigned));
    out.tamper.push({ what: 'block, re-signed by the author: the amount', ok: x.ok, why: x.why, index: x.index, text: x.text, expect: 'order' });
    const relayed = parseCanon(r.text);
    relayed.orders[i].allow[0].amount = 1000;
    const y = await b.receive(canon(relayed));
    out.tamper.push({ what: 'block as relayed: the amount', ok: y.ok, why: y.why, expect: 'signature' });
  }
  out.tamperHeadKept = JSON.stringify(b.head) === before;
  const g = await b.receive(r.text);
  out.genuineTaken = g.ok;
  out.afterAlice = coins(b, alice);
  out.afterReceipt = i >= 0 ? [blk.receipts[i].ending, blk.receipts[i].reason] : null;
  out.ms = Math.round(performance.now() - t0);
  return out;
}

/**
 * The third run of delivery 3 (blockchain/CONTRACT.md, "What a program may do with what is another's",
 * the last two bullets), on small chains of their own, an author node and a checker node each.
 *   retired: Bob's `till` v1 pays anyone who calls it; Bob replaces it (no keep) by v2, which pays only
 *     him. Mallory calls v1 by its id (an order) and through `till@1` from her program `via`: refused
 *     217 / fault 217, nothing taken, the store unchanged but for Mallory's sequence number; by name the
 *     call takes v2. Bob's `safe` v1 is replaced with keep: Mallory's calls by id and through @1 still
 *     work; in one block Mallory calls through @1, Bob retires it, Mallory calls again by @1 and by id:
 *     the first ran, the later two are refused/fault 217. Installing the retired version again is 217.
 *   hidden: a seed `probe` with reach {input.p}/* given p = "~seq" (write, read, delete, scan) and a
 *     seed `all` with reach * writing "~seq/<who>" and reading "~prog": each a fault 216 and the store
 *     unchanged but for the signer's sequence number; the victim's sequence number is kept (a replay of
 *     their old order is still refused); a view of `all` scanning "" shows no key beginning with "~".
 */
export async function registryProbe(m) {
  const t0 = performance.now();
  const { signOrder, genesisHash, makeGenesis, readBlock } = m.chain;
  const { parseCanon } = m.canon;
  const { LEDGER, LEDGER_NAME, COIN, balanceKey } = m.ledger;
  const { fullName, KEY, seed } = m.registry;
  const ed = m.crypto.ed25519, H = m.crypto.hash;
  const pairsOf = (node) => parseCanon(node.snapshotText()).pairs;
  /** The keys whose value differs between two snapshots (added, removed or changed). */
  const diff = (a, b) => {
    const x = new Map(a), y = new Map(b), out = [];
    for (const [k, v] of x) if (y.get(k) !== v) out.push(k);
    for (const k of y.keys()) if (!x.has(k)) out.push(k);
    return out.sort();
  };
  async function small(label, seeds) {
    const author = await ed.signer(H('chain-box ' + label + ' author'));
    const ps = [await ed.signer(H('chain-box ' + label + ' 0')), await ed.signer(H('chain-box ' + label + ' 1'))];
    const genesis = makeGenesis('chain-box-' + label, author.pub, seeds);
    const chainId = genesisHash(genesis);
    const a = await m.Node.create({ genesis, signer: author }), b = await m.Node.create({ genesis });
    const seq = [1, 1], refusedAtQueue = [];
    const order = (i, fields) => signOrder(ps[i], chainId, seq[i]++, fields);
    const put = async (o) => { const r = await a.submit(await o); if (!r.ok) refusedAtQueue.push(r.why); return r; };
    let checkerRefused = null;
    const block = async () => {
      const r = await a.author();
      const c = await b.receive(r.text);
      if (!c.ok && !checkerRefused) checkerRefused = { height: r.height, why: c.why, text: c.text };
      return readBlock(r.text).block.receipts.map((x) => [x.ending, x.reason]);
    };
    return { ps, chainId, a, b, seq, order, put, block, refusedAtQueue, checker: () => checkerRefused, agree: () => JSON.stringify(a.head) === JSON.stringify(b.head) };
  }
  const install = (name, p, keep) => ({ kind: 'install', name, size: 'mine', era: 2, source: p.source, reach: p.reach, ...(keep ? { keep: true } : {}) });
  const out = { ms: 0 };

  // ---- retired, kept, retired by its owner ----
  {
    const s = await small('retired', [LEDGER]);
    const [bob, mal] = s.ps, till = fullName(bob.pub, 'till'), safe = fullName(bob.pub, 'safe');
    const coins = (p) => Number(s.a.read(balanceKey(p, COIN)) || 0);
    const pay = (dir) => `write(join([x.owner, "/${dir}/paid"], ""), x.n); return call("${LEDGER_NAME}:move", {to: signer(), thing: "${COIN}", amount: x.n});`;
    const V1 = (dir) => ({ source: `fn main(x) { ${pay(dir)} }\n`, reach: { write: ['{owner}/' + dir + '/*'] } });
    const V2 = (dir) => ({ source: `fn main(x) { if caller() != x.owner { fail("only the owner"); } ${pay(dir)} }\n`, reach: { write: ['{owner}/' + dir + '/*'] } });
    const ledger = (i, entry, input) => s.order(i, { kind: 'call', program: LEDGER_NAME, entry, input: JSON.stringify(input) });
    const callId = (i, program, input, id) => s.order(i, { kind: 'call', program, input: JSON.stringify(input), ...(id ? { id } : {}) });
    const via = (to, n) => s.order(1, { kind: 'call', program: fullName(mal.pub, 'via'), input: JSON.stringify({ to, owner: bob.pub, n }) });
    const R = out.retired = {};
    await s.put(s.order(0, install('till', V1('till'))));
    await s.put(ledger(0, 'claim', {}));
    await s.put(ledger(0, 'move', { to: till, thing: COIN, amount: 800 }));
    await s.put(s.order(0, install('till', V2('till'))));   // replaces v1, not kept: retired
    await s.put(s.order(1, install('via', { source: 'fn main(x) { return call(join([x.to, "@1"], ""), x); }\n', reach: {} })));
    await s.put(s.order(0, install('safe', V1('safe'))));
    await s.put(ledger(0, 'move', { to: safe, thing: COIN, amount: 100 }));
    await s.put(s.order(0, install('safe', V2('safe'), true)));   // replaces v1, kept
    R.setup = await s.block();
    const v1 = parseCanon(s.a.read(KEY.version(bob.pub, 'till', 1))), k1 = parseCanon(s.a.read(KEY.version(bob.pub, 'safe', 1)));
    R.states = [parseCanon(s.a.read(KEY.state(bob.pub, v1))).state, parseCanon(s.a.read(KEY.state(bob.pub, k1))).state];
    // Mallory's calls of the retired till: by id, through @1, and by name (v2, refused by its rule)
    let before = pairsOf(s.a);
    await s.put(callId(1, till, { owner: bob.pub, n: 300 }, v1));
    await s.put(via(till, 500));
    await s.put(callId(1, till, { owner: bob.pub, n: 100 }));
    R.retiredCalls = await s.block();
    R.retiredChanged = diff(before, pairsOf(s.a));
    R.retiredCoins = [coins(till), coins(mal.pub)];
    R.sourceKept = parseCanon(s.a.read(KEY.program(bob.pub, v1))).source === V1('till').source;
    R.retiredView = (await s.a.view(till, 'main', '{}', null, v1)).reason;
    // the kept safe: by id and through @1
    await s.put(callId(1, safe, { owner: bob.pub, n: 10 }, k1));
    await s.put(via(safe, 20));
    R.keptCalls = await s.block();
    R.keptCoins = [coins(safe), coins(mal.pub)];
    // one block: through @1, Bob retires it, through @1 again, by id
    await s.put(via(safe, 5));
    await s.put(s.order(0, { kind: 'retire', name: 'safe', version: 1 }));
    await s.put(via(safe, 5));
    await s.put(callId(1, safe, { owner: bob.pub, n: 5 }, k1));
    R.retireBlock = await s.block();
    R.afterRetireCoins = [coins(safe), coins(mal.pub)];
    R.keptState = parseCanon(s.a.read(KEY.state(bob.pub, k1))).state;
    // never brought back: installing v1 again, retiring it again
    await s.put(s.order(0, install('till', V1('till'))));
    await s.put(s.order(0, { kind: 'retire', name: 'safe', version: 1 }));
    R.again = await s.block();
    R.byName = parseCanon(s.a.read(KEY.name(bob.pub, 'till')));
    R.v2 = parseCanon(s.a.read(KEY.version(bob.pub, 'till', 2)));
    R.seqKey = KEY.seq(mal.pub);
    R.refusedAtQueue = s.refusedAtQueue; R.checkerRefused = s.checker(); R.headsAgree = s.agree();
  }

  // ---- the chain's own records ----
  {
    const PROBE = seed('probe', 'fn main(x) { write(join([x.p, "/", x.who], ""), 0); return 0; }\nentry fn look(x) { return read(join([x.p, "/", x.who], "")); }\nentry fn wipe(x) { delete(join([x.p, "/", x.who], "")); return 0; }\nentry fn walk(x) { return scan(join([x.p, "/"], ""), null, 10); }\n', { write: ['{input.p}/*'] });
    const ALL = seed('all', 'entry fn put(x) { write(x.k, 1); return 0; }\nentry fn look(x) { return read(x.k); }\nview fn names(x) { return scan(x.p, x.after, x.n); }\nfn main(x) { return 0; }\n', { write: ['*'] });
    const s = await small('hidden', [LEDGER, PROBE, ALL]);
    const [p0, p1] = s.ps, who = p1.pub;
    const X = out.hidden = {};
    const note = (i) => s.order(1, { kind: 'install', name: 'n' + i, size: 'mine', era: 2, source: 'fn main(x) { return ' + i + '; }\n', reach: { write: ['{owner}/note/*'] } });
    const victimFirst = await note(0);
    await s.put(victimFirst);
    for (let i = 1; i < 3; i++) await s.put(note(i));
    X.setup = await s.block();
    X.victimSeqBefore = s.a.read(KEY.seq(who));
    const call = (name, entry, input) => s.order(0, { kind: 'call', program: 'chain.' + name, ...(entry === 'main' ? {} : { entry }), input: JSON.stringify(input) });
    const tries = [
      ['probe main {p: "~seq"} (sets the victim\'s sequence number back)', call('probe', 'main', { p: '~seq', who })],
      ['probe look {p: "~seq"}', call('probe', 'look', { p: '~seq', who })],
      ['probe wipe {p: "~seq"}', call('probe', 'wipe', { p: '~seq', who })],
      ['probe walk {p: "~seq"} (a scan)', call('probe', 'walk', { p: '~seq', who })],
      ['probe main {p: "~name/chain"}', call('probe', 'main', { p: '~name/chain', who: 'ledger' })],
      ['all put "~seq/<who>"', call('all', 'put', { k: '~seq/' + who })],
      ['all look "~prog"', call('all', 'look', { k: '~prog' })],
    ];
    const before = pairsOf(s.a);
    for (const [, o] of tries) await s.put(o);
    const rec = await s.block();
    X.tries = tries.map(([what], i) => ({ what, receipt: rec[i] }));
    X.changed = diff(before, pairsOf(s.a));
    X.signerSeqKey = KEY.seq(p0.pub);
    X.victimSeqAfter = s.a.read(KEY.seq(who));
    X.replay = (await s.a.submit(victimFirst)).why;
    // a control: the same probe on an ordinary prefix writes
    await s.put(call('probe', 'main', { p: 'x', who }));
    X.control = { receipt: (await s.block())[0], value: s.a.read('x/' + who) };
    const keys = await s.a.view('chain.all', 'names', JSON.stringify({ p: '', after: null, n: 1000 }));
    X.scanAll = { ending: keys.ending, count: keys.ending === 0 ? JSON.parse(keys.result).length : -1, hidden: keys.ending === 0 ? JSON.parse(keys.result).filter((k) => k.startsWith('~')).length : -1 };
    X.scanHidden = (await s.a.view('chain.all', 'names', JSON.stringify({ p: '~', after: null, n: 5 }))).reason;
    X.refusedAtQueue = s.refusedAtQueue; X.checkerRefused = s.checker(); X.headsAgree = s.agree();
  }
  out.ms = Math.round(performance.now() - t0);
  return out;
}

export async function priceProbe(PriceNode, m, texts, first) {
  const t0 = performance.now();
  const { genesis } = await genesisOf(m);
  const node = await PriceNode.create({ genesis });
  let refused = null, accepted = 0;
  for (let h = 1; h <= first && h <= texts.length; h++) {
    const r = await node.receive(texts[h - 1]);
    if (!r.ok) { refused = { height: r.height, why: r.why, index: r.index, field: r.field, expected: r.expected, got: r.got, text: r.text }; break; }
    accepted++;
  }
  return { accepted, refused, head: node.head, ms: Math.round(performance.now() - t0) };
}
