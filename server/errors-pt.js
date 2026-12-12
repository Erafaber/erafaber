// Portuguese text for the errors a player can cause from the browser (SPEC: WebSocket errors are
// "Portuguese where the player can fix it"). world.js and market.js throw clear English messages
// for the AI (MCP keeps them as they are); index.js passes them through toPortuguese() before
// sending {t:'error'} to a browser. Unknown messages get a generic Portuguese sentence.
import { MATERIALS, STATIONS, NODES, UNITS, RECIPES } from './rules.js';

const lower = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const item = (k) => lower(MATERIALS[k]?.name) || k;
const station = (k) => lower(STATIONS[k]?.name) || k;
const node = (k) => lower(NODES[k]?.name) || k;
const KIND = { settler: 'colono', animal: 'cão de guarda', ballista: 'balista', unit: 'unidade', part: 'peça', station: 'estação' };
const kind = (k) => KIND[k] || UNITS[k]?.name || k;
const RECIPE = { charcoal: 'carvão vegetal' };
const recipe = (k) => RECIPE[k] || (RECIPES[k] ? item(Object.keys(RECIPES[k].out)[0]) : k);
/** "5 wood, 2 stone" → "5 madeira, 2 pedra" */
const bag = (s) => (s === 'nothing' ? 'nada' : s.replace(/(\d+) ([a-z_]+)/g, (_, n, k) => `${n} ${item(k)}`));
const tool = (k) => (k === 'iron_tools' ? 'ferramentas de ferro' : 'ferramentas de pedra');

// [pattern, (match) => Portuguese]. The first pattern that matches wins.
const RULES_PT = [
  // units and orders
  [/^No free housing: (\d+) settlers for (\d+) places/, (m) => `Sem moradia livre: ${m[1]} colonos para ${m[2]} lugares. Construa uma cama (${bag(Object.entries(STATIONS.bed.cost).map(([k, n]) => `${n} ${k}`).join(', '))}) para abrigar mais um.`],
  [/^Your land already has (\d+) nodes \(max (\d+)\)/, (m) => `Sua terra já tem ${m[1]} recursos (máximo ${m[2]}); remova um primeiro.`],
  [/^Your land already has (\d+) units \(max (\d+)\)/, (m) => `Sua terra já tem ${m[1]} unidades (máximo ${m[2]}).`],
  [/^Not enough materials to recruit a (\w+): missing (.+?) \(cost (.+)\)$/, (m) => `Faltam materiais para recrutar ${kind(m[1])}: ${bag(m[2])} (custa ${bag(m[3])}).`],
  [/^The spot .* is blocked/, () => 'Esse lugar está bloqueado; escolha um lugar livre.'],
  [/^Unit "(.*)" is not one of your units$/, () => 'Essa unidade não é sua (ou não existe mais).'],
  [/^Only settlers can use weapons/, () => 'Só colonos podem usar armas.'],
  [/^(.+) must be on your land to change weapons/, (m) => `${m[1]} precisa estar na sua terra para trocar de arma (mande voltar para casa).`],
  [/^No (\w+) in stock/, (m) => `Não há ${item(m[1])} no estoque. Fabrique um primeiro.`],
  [/^Not enough storage to put the (\w+) back/, (m) => `Estoque cheio: não cabe ${item(m[1])} de volta. Construa caixotes ou gaste materiais.`],
  [/^Harvesting (\w+) needs tool tier (\d+); your land has (\d+)\. Craft (\w+) first/, (m) => `Para coletar ${node(m[1])} sua terra precisa de ${tool(m[4])}. Fabrique ${tool(m[4])} primeiro.`],
  [/^That land is in truce: its nodes/, () => 'Essa terra está em trégua (dono ausente): seus recursos não podem ser coletados agora.'],
  [/^Node "(.*)" not found/, () => 'Esse recurso não existe mais.'],
  [/^Node "(.*)" is a (\w+) \(water\): it cannot be gathered/, () => 'Água não se coleta: as unidades bebem sozinhas na lagoa ou no poço quando têm sede.'],
  [/^Target (\w+) "(.*)" not found/, (m) => `Alvo não encontrado (${kind(m[1])} já destruída ou fora de alcance).`],
  [/^You cannot attack your own land or units/, () => 'Você não pode atacar a sua própria terra nem as suas unidades.'],
  [/^That target is protected by truce/, () => 'O alvo está em trégua (dono ausente) e não pode ser atacado agora.'],
  [/^You cannot raid your own land/, () => 'Você não pode saquear a sua própria terra.'],
  [/^Land (\d+) has no owner/, () => 'Essa terra não tem dono: não há o que saquear.'],
  [/^Land (\d+) is in truce/, () => 'Essa terra está em trégua (dono ausente) e não pode ser saqueada agora.'],
  [/^No unit could take this order: (.*)$/, (m) => `Nenhuma unidade pode cumprir essa ordem (${m[1]
    .replace(/a ballista never moves/g, 'balista não se move')
    .replace(/a (\w+) cannot carry anything/g, (_, k) => `${kind(k)} não carrega nada`)
    .replace(/a guard dog never leaves its land/g, 'cão de guarda não sai da terra')}).`],
  [/^Too many unit ids/, () => 'Unidades demais selecionadas.'],
  [/^(unitIds|order)/, () => 'Ordem inválida.'],
  // crafting
  [/^(\w+) needs a (\w+) on your land/, (m) => `Para fabricar ${recipe(m[1])} sua terra precisa de: ${station(m[2])}.`],
  [/^Not enough materials to craft (\w+) x(\d+): missing (.+?) \(needs (.+)\)$/, (m) => `Faltam materiais para fabricar ${recipe(m[1])}${m[2] !== '1' ? ` x${m[2]}` : ''}: ${bag(m[3])} (precisa de ${bag(m[4])}).`],
  [/^Not enough storage: the stockpile would hold (\d+) of (\d+)( \((\d+) of it in escrow)?/, (m) => `Estoque cheio: ficaria com ${m[1]} de ${m[2]}${m[4] ? ` (${m[4]} reservados em ofertas do mercado)` : ''}. Construa caixotes ou gaste materiais.`],
  [/^Unknown recipe/, () => 'Receita desconhecida.'],
  [/^times must be/, () => 'Quantidade inválida.'],
  // stations
  [/^Your land already has (\d+) (\w+) \(max (\d+)\)/, (m) => `Sua terra já tem ${m[1]} ${station(m[2])} (máximo ${m[3]}).`],
  [/^The (\w+) \(footprint .*\) sticks out of the land/, (m) => `${cap(station(m[1]))} sairia dos limites da sua terra.`],
  [/^Not enough materials for a (\w+): missing (.+?) \(cost (.+)\)$/, (m) => `Faltam materiais para ${station(m[1])}: ${bag(m[2])} (custa ${bag(m[3])}).`],
  [/^The (\w+) would cover the stockpile spot/, (m) => `${cap(station(m[1]))} cobriria o depósito; deixe espaço livre em volta dele.`],
  [/^The (\w+) overlaps part/, (m) => `${cap(station(m[1]))} ficaria em cima de uma construção.`],
  [/^The (\w+) overlaps station \S+ \((\w+)\)/, (m) => `${cap(station(m[1]))} ficaria em cima de ${station(m[2])}.`],
  [/^The (\w+) overlaps node \S+ \((\w+)\)/, (m) => `${cap(station(m[1]))} ficaria em cima de ${node(m[2])}; remova o recurso ou escolha outro lugar.`],
  [/^The (\w+) would be on top of unit \S+ \((.*)\); a ballista/, (m) => `${cap(station(m[1]))} ficaria em cima da sua balista, que não se move; construa em outro lugar.`],
  [/^The (\w+) would be on top of unit \S+ \((.*)\)/, (m) => `${cap(station(m[1]))} ficaria em cima de ${m[2]}, que não é seu; espere ele sair.`],
  [/^Station "(.*)" is not on your land/, () => 'Essa estação não está na sua terra.'],
  [/^type must be one of/, () => 'Tipo de estação inválido.'],
  [/^rot must be/, () => 'Rotação inválida.'],
  [/^Only a sign takes text/, () => 'Só a placa tem texto.'],
  [/^text is too long/, () => 'Texto longo demais (máximo 80 letras).'],
  [/^(x|z) must be a number/, () => 'Posição inválida.'],
  // trees and nodes
  [/^Too close to node \S+ \((\w+)\)/, (m) => `Perto demais de ${node(m[1])}; plante mais longe.`],
  [/^Not enough materials to plant a tree: missing (.+?) \(cost (.+)\)$/, (m) => `Faltam materiais para plantar uma árvore: ${bag(m[1])} (custa ${bag(m[2])}).`],
  [/^Not enough materials to plant a bush: missing (.+?) \(cost (.+)\)$/, (m) => `Faltam materiais para plantar um arbusto de frutas: ${bag(m[1])} (custa ${bag(m[2])}).`],
  [/^The (tree|bush) (.*)/, () => 'Não dá para plantar aqui: o lugar está ocupado.'],
  [/^Your land needs a water source: build another well first/, () => `Sua terra precisa de uma fonte de água e não tem lagoa: construa outro poço (${bag(Object.entries(STATIONS.well.cost).map(([k, n]) => `${n} ${k}`).join(', '))}) antes de remover este.`],
  [/^Your land needs a water source: build a well/, () => `Sua terra precisa de uma fonte de água: construa um poço (${bag(Object.entries(STATIONS.well.cost).map(([k, n]) => `${n} ${k}`).join(', '))}) antes de remover a lagoa.`],
  [/^Node "(.*)" is not on your land/, () => 'Esse recurso não está na sua terra.'],
  // market
  [/^An offer needs something in give or in want/, () => 'A oferta precisa ter algo para dar ou para receber.'],
  [/^A gift \(empty want\) must be directed/, () => 'Um presente (sem pedir nada) precisa de um destinatário.'],
  [/^Player "(.*)" not found/, (m) => `Jogador "${m[1]}" não encontrado.`],
  [/^You cannot make an offer to yourself/, () => 'Você não pode fazer uma oferta para si mesmo.'],
  [/^You already have (\d+) open offers \(max (\d+)\)/, (m) => `Você já tem ${m[1]} ofertas abertas (máximo ${m[2]}); cancele uma primeiro.`],
  [/^Not enough stock to escrow: missing (.+)$/, (m) => `Você não tem o que oferece: faltam ${bag(m[1])}.`],
  [/^You cannot accept your own offer/, () => 'Você não pode aceitar a sua própria oferta; cancele-a.'],
  [/^This offer is directed to another player/, () => 'Essa oferta é para outro jogador.'],
  [/^Not enough stock to accept: missing (.+)$/, (m) => `Você não tem o que a oferta pede: faltam ${bag(m[1])}.`],
  [/^Your storage would overflow \((\d+)\/(\d+)\)/, (m) => `Seu estoque ficaria cheio demais (${m[1]}/${m[2]}). Libere espaço primeiro.`],
  [/^The seller has no storage space/, () => 'O vendedor está sem espaço no estoque; a troca não pode ser feita agora.'],
  [/^You would store (\d+) blueprint parts \(max (\d+)/, (m) => `Projetos demais guardados (${m[1]} peças, máximo ${m[2]}, contando os que estão em ofertas); apague projetos ou cancele ofertas primeiro.`],
  [/^Your blueprint collection is full/, () => 'Sua coleção de projetos está cheia; apague algum primeiro.'],
  [/^Only the seller or the addressed player can cancel/, () => 'Só quem fez a oferta (ou o destinatário) pode cancelá-la.'],
  [/^Offer "(.*)" not found/, () => 'Essa oferta não existe mais (já foi aceita ou cancelada).'],
  [/^Blueprint "(.*)" not found/, () => 'Esse projeto não está na sua coleção.'],
  [/^give\.blueprints must be an array of up to (\d+) blueprint ids/, (m) => `No máximo ${m[1]} projetos por oferta.`],
  [/^(give|want)[.\w]*: unknown item "(.*)"/, (m) => `Item desconhecido: ${m[2]}.`],
  [/^(give|want)[.\w]*: "(\w+)" must be an integer from 1 to (\d+)/, (m) => `Quantidade de ${item(m[2])} inválida (de 1 a ${m[3]}).`],
  [/^(give|want|offer|to)\b/, () => 'Oferta inválida.'],
  [/^Unknown player/, () => 'Jogador desconhecido; entre de novo.'],
];
function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

/** English world/market error → Portuguese for the browser. */
export function toPortuguese(message) {
  const msg = String(message ?? '');
  for (const [re, fn] of RULES_PT) {
    const m = re.exec(msg);
    if (m) return fn(m);
  }
  return 'Não foi possível fazer isso agora.';
}
