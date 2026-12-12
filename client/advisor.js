// Derives, from RULES and the land's private state, what the land can make right now and
// what is missing for the nearest next things. Pure functions; Portuguese output.
import { bagMissing, bagTotal, itemName, stationName, nodeName, unitKindName } from './util.js';

// Short reasons shown next to goals (flavour text only; numbers come from RULES).
const WHY = {
  stone_tools: 'colonos colhem mais rápido e podem minerar carvão e ferro',
  iron_tools: 'coleta ainda mais rápida; permite minerar ouro e cristal',
  plank: 'material de construção e de caixotes e camas',
  rope: 'para arcos, ferramentas de ferro e balistas',
  bow: 'arma de longo alcance para um colono',
  crossbow: 'arma mais forte, de maior alcance',
  brick: 'paredes resistentes e a fornalha',
  charcoal: 'combustível da fornalha',
  glass: 'janelas e construções altas',
  iron: 'ferramentas, bestas, balistas e armadilhas',
  coin: 'moeda para comerciar',
  workbench: 'faz tábuas, cordas e arcos',
  kiln: 'faz tijolos e carvão',
  furnace: 'faz vidro, ferro e moedas',
  bed: 'abriga mais um colono',
  well: 'água para beber: colonos e cães vão até ele sozinhos',
  campfire: 'cura seus colonos por perto',
  spike_trap: 'fere invasores que pisam nela',
  sign: 'mostra um texto na sua terra',
  settler: 'mais mãos para coletar e lutar',
  animal: 'defende a sua terra',
  ballista: 'defesa fixa de longo alcance',
};

export function landInfo(R, land, plot, myUnits = [], { ponds = null } = {}) {
  const stations = plot?.stations || [];
  const count = (t) => stations.filter((s) => s.type === t).length;
  const stock = land?.stock || {};
  const cap = land?.cap ?? (R.STORAGE.BASE + R.STORAGE.PER_CRATE * count('crate'));
  const used = land?.used ?? bagTotal(stock);   // stock + escrow in market offers (both take room)
  const toolTier = land?.toolTier ?? 0;
  const beds = count('bed');
  let housing = land?.housing;
  if (typeof housing !== 'number') housing = housing?.max ?? housing?.cap ?? (R.UNITS.BASE_HOUSING + beds);
  const settlers = myUnits.filter((u) => u.kind === 'settler').length;
  // needs (only with a server that has them): water sources on the land and who sleeps where
  const needs = !!R.NEEDS;
  const wells = Object.entries(R.STATIONS).filter(([, d]) => d.water).reduce((n, [id]) => n + count(id), 0);
  const water = ponds == null ? null : ponds + wells;
  const sleeping = myUnits.filter((u) => u.state === 'sleeping').length;
  const onGround = Math.max(0, sleeping - beds);   // one unit per bed; the rest sleep on the ground
  return { stations, count, stock, cap, used, toolTier, housing, settlers, units: myUnits.length, needs, ponds, wells, water, beds, sleeping, onGround };
}

function toolLabel(R, tier) {
  for (const k in R.MATERIALS) if (R.MATERIALS[k].tool === tier) return R.MATERIALS[k].name;
  return `ferramentas nível ${tier}`;
}

/** Portuguese hint on how to obtain an item. */
export function howToGet(R, info, item) {
  const nodes = Object.entries(R.NODES).filter(([, n]) => n.gives === item);
  if (nodes.length) {
    const [type, n] = nodes[0];
    let where = '';
    const onLand = R.START.NODES[type];
    const inCrater = R.WILD.CRATER[type];
    const inWild = R.WILD.PER_STRIP[type];
    if (!onLand) where = inCrater && !inWild ? ' na Cratera (centro do mapa)' : ' nas faixas selvagens entre as terras';
    const tool = n.tool > info.toolTier ? ` — precisa de ${toolLabel(R, n.tool)}` : '';
    return { text: `colete em ${nodeName(type)}${where}${tool}`, kind: 'gather', nodeType: type, blocked: !!tool };
  }
  const rec = Object.entries(R.RECIPES).find(([, r]) => r.out[item]);
  if (rec) {
    const [id, r] = rec;
    if (r.station && !info.count(r.station)) return { text: `fabrique na ${stationName(r.station)} (construa uma primeiro)`, kind: 'craft', recipe: id, blocked: true };
    return { text: r.station ? `fabrique na ${stationName(r.station)}` : 'fabrique à mão', kind: 'craft', recipe: id };
  }
  return { text: 'compre no Mercado', kind: 'market' };
}

function itemDifficulty(R, info, item, amount, depth = 0) {
  const how = howToGet(R, info, item);
  if (how.kind === 'gather') {
    const n = R.NODES[how.nodeType];
    let d = amount * (R.START.NODES[how.nodeType] ? 1 : 2);
    if (n.tool > info.toolTier) d += 25 + (depth < 2 ? itemDifficulty(R, info, n.tool === 1 ? 'stone_tools' : 'iron_tools', 1, depth + 1) : 50);
    return d;
  }
  if (how.kind === 'craft') {
    const r = R.RECIPES[how.recipe];
    let d = 4;
    if (r.station && !info.count(r.station)) d += 30 + (depth < 2 ? bagScore(R, info, bagMissing(info.stock, R.STATIONS[r.station].cost), depth + 1) : 60);
    const per = Object.values(r.out)[0] || 1;
    const times = Math.ceil(amount / per);
    if (depth < 2) for (const k in r.in) d += itemDifficulty(R, info, k, Math.max(0, r.in[k] * times - (info.stock[k] || 0)), depth + 1) * 0.8;
    return d;
  }
  return 200 + amount;
}
function bagScore(R, info, missing, depth = 0) {
  let s = 0;
  for (const k in missing) s += itemDifficulty(R, info, k, missing[k], depth);
  return s;
}

/** Every recipe/station/recruit with its status. */
export function catalog(R, info) {
  const out = [];
  for (const [id, r] of Object.entries(R.RECIPES)) {
    const noStation = r.station && !info.count(r.station);
    const missing = bagMissing(info.stock, r.in);
    const net = bagTotal(r.out) - bagTotal(r.in);
    const full = info.used + net > info.cap;
    const ok = !noStation && !Object.keys(missing).length && !full;
    out.push({ kind: 'recipe', id, name: recipeLabel(R, id), cost: r.in, out: r.out, station: r.station, noStation, missing, full, ok, why: WHY[id] || '' });
  }
  for (const [id, s] of Object.entries(R.STATIONS)) {
    const n = info.count(id);
    const missing = bagMissing(info.stock, s.cost);
    const maxed = n >= s.max;
    out.push({ kind: 'station', id, name: s.name, cost: s.cost, have: n, max: s.max, maxed, missing, ok: !maxed && !Object.keys(missing).length, why: stationWhy(R, id) });
  }
  for (const id of ['settler', 'animal', 'ballista']) {
    const u = R.UNITS[id];
    if (!u) continue;
    const missing = bagMissing(info.stock, u.cost);
    const noHouse = id === 'settler' && info.settlers >= info.housing;
    const maxed = info.units >= R.UNITS.MAX_PER_LAND;
    out.push({ kind: 'recruit', id, name: u.name, cost: u.cost, missing, noHouse, maxed, ok: !noHouse && !maxed && !Object.keys(missing).length, why: WHY[id] || '' });
  }
  return out;
}

export function recipeLabel(R, id) {
  const out = R.RECIPES[id]?.out || {};
  const k = Object.keys(out)[0];
  return k ? `${itemName(k)}${out[k] > 1 ? ` ×${out[k]}` : ''}` : id;
}

export function stationWhy(R, id) {
  const makes = Object.entries(R.RECIPES).filter(([, r]) => r.station === id).map(([rid]) => itemName(Object.keys(R.RECIPES[rid].out)[0]));
  if (makes.length) return `faz ${makes.join(', ')}`;
  if (id === 'crate') return `+${R.STORAGE.PER_CRATE} de capacidade no estoque`;
  if (id === 'bed') return R.NEEDS ? 'abriga mais um colono e é onde ele dorme (descansa mais rápido que no chão)' : 'abriga mais um colono';
  if (R.STATIONS[id]?.water) return WHY.well;
  if (id === 'campfire' && R.STATIONS.campfire.heal) return `cura ${R.STATIONS.campfire.heal.perS} de vida/s num raio de ${R.STATIONS.campfire.heal.radius}`;
  if (id === 'spike_trap' && R.STATIONS.spike_trap.trap) return `${R.STATIONS.spike_trap.trap.damage} de dano em invasores`;
  return WHY[id] || '';
}

/** The "Próximos passos" analysis. */
export function nextSteps(R, info, myUnits = []) {
  const all = catalog(R, info);
  const skip = (c) => (c.kind === 'recipe' && ((c.id === 'stone_tools' && info.toolTier >= 1) || (c.id === 'iron_tools' && info.toolTier >= 2)))
    || (c.kind === 'station' && c.maxed) || (c.kind === 'recruit' && c.maxed);
  const now = all.filter((c) => c.ok && !skip(c)).sort((a, b) => prio(a, info) - prio(b, info));
  const later = all.filter((c) => !c.ok && !skip(c)).map((c) => {
    let score = bagScore(R, info, c.missing);
    const reasons = [];
    if (c.noStation) { score += 30 + bagScore(R, info, bagMissing(info.stock, R.STATIONS[c.station].cost)); reasons.push({ text: `precisa de uma ${stationName(c.station)}`, station: c.station }); }
    if (c.noHouse) { score += 20; reasons.push({ text: 'sem lugar: construa uma Cama' }); }
    if (c.full) reasons.push({ text: 'estoque sem espaço: construa um Caixote' });
    const missing = Object.keys(c.missing).map((k) => ({ item: k, amount: c.missing[k], how: howToGet(R, info, k) }));
    return { ...c, score: score + (c.kind === 'station' && c.have === 0 ? -6 : 0), reasons, missingList: missing };
  }).sort((a, b) => a.score - b.score);

  const tips = needTips(R, info, myUnits);
  const idle = myUnits.filter((u) => u.kind === 'settler' && (!u.order || u.order.type === 'idle') && (u.state === 'idle' || !u.state));
  if (idle.length) tips.push({ text: `${idle.length} ${idle.length > 1 ? 'colonos parados' : 'colono parado'}: selecione e clique com o botão direito numa árvore, rocha ou arbusto para coletar.`, action: 'selectIdle' });
  const blocked = myUnits.filter((u) => u.state === 'blocked');
  if (blocked.length) tips.push({ text: `${blocked.length} com o caminho bloqueado: quebre a parede (clique direito nela) ou mande voltar.`, warn: true });
  const full = myUnits.filter((u) => u.state === 'full');
  if (full.length || info.used >= info.cap * 0.9) tips.push({ text: `Estoque ${info.used}/${info.cap}: construa um ${stationName('crate')} para guardar mais.`, warn: true });
  const canPaySettler = !Object.keys(bagMissing(info.stock, R.UNITS.settler.cost)).length;
  if (canPaySettler && info.settlers >= info.housing && info.units < R.UNITS.MAX_PER_LAND) tips.push({ text: `Todos os ${info.housing} lugares estão ocupados: cada ${stationName('bed')} abriga mais um colono.` });
  if (!myUnits.length) tips.push({ text: 'Você está sem unidades: um andarilho chega sozinho em breve.' });
  return { now, later: later.slice(0, 6), tips };
}

/** Warnings about hunger, thirst and sleep: they come before every other advice. */
export function needTips(R, info, myUnits = []) {
  const tips = [];
  if (!R.NEEDS || !myUnits.some((u) => u.needs)) return tips;
  const food = 'food';
  if (R.MATERIALS[food] && !(info.stock[food] > 0)) {
    const how = howToGet(R, info, food);
    tips.push({ text: `Sem ${itemName(food).toLowerCase()} no estoque: os colonos vão passar fome. ${cap(how.text)} ou peça à sua IA para plantar arbustos.`, warn: true, need: 'hunger', node: how.nodeType });
  }
  if (info.water === 0) {
    const well = Object.keys(R.STATIONS).find((id) => R.STATIONS[id].water) || 'well';
    tips.push({ text: `Sem água na sua terra: os colonos vão passar sede. Construa um ${stationName(well)} (aba Estações).`, warn: true, need: 'thirst', action: 'tab', tab: 'estacoes' });
  }
  if (info.onGround > 0) {
    const n = info.onGround;
    tips.push({ text: `${n} ${n > 1 ? 'colonos dormem' : 'colono dorme'} no chão por falta de cama: construa mais ${stationName('bed')}s (aba Estações).`, warn: true, need: 'energy', action: 'tab', tab: 'estacoes' });
  }
  return tips;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function prio(c, info) {
  if (c.kind === 'station' && c.have === 0 && c.id !== 'sign') return 0;
  if (c.kind === 'recipe' && /tools/.test(c.id)) return 1;
  if (c.kind === 'recruit') return 3;
  if (c.kind === 'recipe') return 2;
  return 4;
}

export function kindLabel(c) {
  return c.kind === 'recipe' ? 'Fabricar' : c.kind === 'station' ? 'Construir' : 'Recrutar';
}
export { unitKindName };
