# Mundo IA — especificação do protótipo (contrato entre módulos)

Mundo aberto PvP no navegador. Cada jogador recebe um **terreno** limitado e constrói nele
usando a **própria IA** (Claude Code, Codex ou qualquer cliente MCP), que se conecta ao
servidor MCP do jogo. Câmera vista de cima, renderização 3D (Three.js).

Este arquivo é o contrato. Cada módulo é escrito por um agente diferente, em paralelo:
**siga os nomes, formatos e assinaturas daqui exatamente**. Se algo estiver ambíguo, escolha
a opção mais simples e registre em `NOTES.md` (uma linha por decisão).

## Stack e regras gerais

- Node 26, ESM (`"type": "module"`), JavaScript puro, sem etapa de build, sem TypeScript.
- Dependências já instaladas: `express@5`, `ws@8`, `zod@4`, `three@0.187`,
  `@modelcontextprotocol/server@2`, `@modelcontextprotocol/node@2`. Não adicione outras
  dependências de runtime.
- Texto visível ao jogador em **português**. Descrições das ferramentas MCP e mensagens de
  erro para a IA em **inglês**. Identificadores de código em inglês.
- Segurança: a IA do jogador **nunca** envia código executável. Tudo é declarativo (blocos,
  NPCs com comportamentos pré-definidos, gatilhos com efeitos pré-definidos), validado e
  limitado por terreno. O servidor é a autoridade de tudo.
- Porta: `process.env.PORT || 3000`. Arquivo de dados: `process.env.DATA_FILE || data/world.json`.

## Arquivos e donos

| Arquivo | Conteúdo |
|---|---|
| `server/config.js` | Constantes (abaixo). |
| `server/world.js` | Classe `World`: estado, simulação, edição de terreno, persistência. |
| `server/mcp.js` | `handleMcpRequest(world, req, res)`: servidor MCP sem estado. |
| `server/index.js` | Express + WebSocket + laço de tick. Liga tudo. |
| `client/index.html`, `client/style.css`, `client/*.js` | Cliente Three.js. |
| `test/*.test.js` | Testes com `node:test` (`npm test`). |
| `README.md` | Como rodar, jogar e conectar a IA. |

## Constantes (`server/config.js`, export nomeado `CONFIG`)

```js
export const CONFIG = {
  GRID: 5,            // 5x5 terrenos
  PLOT_SIZE: 24,      // lado do terreno, em tiles (1 tile = 1 unidade)
  ROAD: 6,            // largura das ruas (área pública) entre terrenos e na borda
  MAX_HEIGHT: 12,     // y válido dos blocos: 0..11
  MAX_BLOCKS: 6000,   // por terreno
  MAX_NPCS: 12,       // por terreno
  MAX_TRIGGERS: 16,   // por terreno
  TICK_HZ: 20,
  PLAYER: { RADIUS: 0.4, SPEED: 7, MAX_HP: 100, RESPAWN_S: 3, INVULN_S: 2 },
  SHOT:   { SPEED: 22, DAMAGE: 20, COOLDOWN_S: 0.35, RANGE: 18, RADIUS: 0.2 },
  NPC:    { RESPAWN_S: 15, MAX_HP: 500, MAX_DAMAGE: 40, MAX_SPEED: 8 },
  BLOCK_TYPES: { grass:'#5a9e4b', dirt:'#8a5a3c', stone:'#8d9199', wood:'#a9773f',
                 brick:'#b5523f', sand:'#e3d39a', water:'#3f8fd8', glass:'#bfe6f2',
                 gold:'#f2c230', lava:'#f25c1f', snow:'#f4f7fb', metal:'#5c6570',
                 leaves:'#3f7d3a', neon:'#39f0c8' },
};
// WORLD_SIZE = GRID*PLOT_SIZE + (GRID+1)*ROAD = 156
```

Também exporte `WORLD_SIZE` e `plotOrigin(index)` → `{x, z}` (canto de menor x/z do terreno;
`index = row*GRID + col`, origem = `ROAD + col*(PLOT_SIZE+ROAD)`, idem para z com `row`).

## Modelo de dados

Coordenadas do mundo: `x` e `z` em `[0, WORLD_SIZE)`, `y` para cima. Coordenadas **locais**
do terreno: `x`,`z` em `0..23`, `y` em `0..11`. Toda a API de edição (e as ferramentas MCP)
usa coordenadas locais; estado dinâmico (jogadores, NPCs, tiros) usa coordenadas do mundo.

```js
// Terreno (estático; muda só por edição)
plot = {
  id,                 // 0..24
  ownerId,            // id do jogador ou null
  ownerName,          // string ou null
  title, description, // texto livre definido pelo dono (≤60 / ≤300 chars)
  spawn: {x, z},      // local; padrão centro (12,12)
  blocks: [[x, y, z, kind], ...],  // kind = nome em BLOCK_TYPES ou cor '#rrggbb'
  npcs: [npcDef, ...],
  triggers: [trigger, ...],
}
npcDef = { id, name, kind,        // kind: 'humanoid' | 'slime' | 'turret' | 'animal'
  color,                          // '#rrggbb'
  x, z,                           // posição inicial local
  behavior,                       // 'idle' | 'wander' | 'patrol' | 'guard'
  patrol: [{x,z}, ...],           // local; usado por 'patrol' (≤8 pontos)
  hp, damage, speed, range,       // range: alcance de ataque (1.2 = corpo a corpo; >2 = atira)
  hostile,                        // true: ataca visitantes (não o dono) dentro do terreno
  dialogue }                      // fala mostrada quando um jogador chega perto (≤140 chars)
trigger = { id, name, x, z, w, d, // retângulo local no chão
  color,
  appliesTo,                      // 'everyone' | 'owner' | 'visitors'
  cooldownS,                      // por jogador, ≥0.5
  effects: [ {type:'heal', amount} | {type:'damage', amount}
           | {type:'teleport', x, z}        // local, dentro do mesmo terreno
           | {type:'message', text}
           | {type:'score', amount}         // soma pontos ao jogador (1..100)
           | {type:'speed', multiplier, seconds} ] }  // 0.5..2, ≤10s

// Jogador
player = { id, token, name, plotId, x, z, angle, hp, alive, kills, deaths, score,
  appearance: { color:'#rrggbb', shape:'humanoid'|'robot'|'blob', hat:'none'|'cone'|'crown'|'horns', scale:0.8..1.3 },
  online }
```

Regras de simulação:
- Colisão: um tile com bloco em `y=0` ou `y=1` é sólido para jogadores, NPCs e tiros.
  Blocos `water` e `lava` não bloqueiam; `lava` causa 15 de dano/s a quem está em cima.
- Movimento: o cliente manda só intenção (`mx`,`mz` normalizados, `angle`, `fire`); o
  servidor move. Fora do mundo não passa.
- Tiro: sai na direção `angle`, some ao bater em bloco sólido, jogador, NPC ou no alcance.
  Dano do jogador mata NPCs; NPC morto reaparece em `RESPAWN_S`.
- PvP vale em todo o mundo, **exceto**: o dono dentro do próprio terreno não sofre dano de
  NPCs/gatilhos próprios (sofre de outros jogadores normalmente).
- Morte: +1 kill para quem matou, reaparece no `spawn` do próprio terreno após `RESPAWN_S`,
  com `INVULN_S` de invulnerabilidade.
- NPCs nunca saem do próprio terreno. `guard` fica parado e ataca; `wander` anda ao acaso;
  `patrol` segue os pontos; qualquer um com `hostile:true` persegue/ataca visitantes vivos
  dentro do terreno (turret não se move).

## `server/world.js`

```js
import { EventEmitter } from 'node:events';
export class World extends EventEmitter {
  constructor({ dataFile = null } = {})   // dataFile null = sem persistência (testes)
  load()                                  // lê dataFile se existir
  save()                                  // grava dataFile (síncrono, atômico via rename)
  // jogadores
  join(name, token = null)   // → player. Com token válido retoma; senão cria jogador,
                             //   gera token (crypto.randomUUID) e reivindica um terreno livre.
                             //   Lança Error('WORLD_FULL') se não houver terreno.
  getPlayerByToken(token)    // → player | null
  setOnline(playerId, online)
  setInput(playerId, { mx, mz, angle, fire })
  tick(dt)                   // avança a simulação dt segundos
  // leitura
  staticState()              // → { config: CONFIG, worldSize, plots: [plot...] }
  dynamicState()             // → { players:[{id,name,plotId,x,z,angle,hp,alive,invuln,kills,deaths,score,appearance}],
                             //     npcs:[{id,plotId,x,z,angle,hp,maxHp,alive}],
                             //     shots:[{id,x,z,ownerId}] }   (só jogadores online)
  getPlot(plotId)            // → plot
  // edição — todas recebem playerId, só agem no terreno DELE, validam tudo e
  // lançam Error com mensagem clara em inglês quando inválido.
  placeBlocks(playerId, blocks)            // blocks: [{x,y,z,kind}]  → { placed, total }
  fillBox(playerId, {x1,y1,z1,x2,y2,z2,kind, hollow=false})  → { placed, total }
  removeBox(playerId, {x1,y1,z1,x2,y2,z2}) → { removed, total }
  clearPlot(playerId, { blocks=true, npcs=true, triggers=true }) → { ok:true }
  spawnNpc(playerId, npcInput)             → npcDef
  updateNpc(playerId, npcId, patch)        → npcDef
  removeNpc(playerId, npcId)               → { ok:true }
  createTrigger(playerId, triggerInput)    → trigger
  removeTrigger(playerId, triggerId)       → { ok:true }
  setPlotInfo(playerId, { title, description, spawn }) → plot (sem blocks)
  setAppearance(playerId, appearancePatch) → appearance
}
```

Eventos emitidos (o `index.js` repassa aos clientes):
- `'plot'` `(plot)` — terreno mudou (com debounce interno de ~100 ms por terreno; envia o terreno inteiro).
- `'event'` `(evt)` — `{kind:'kill', killerId, killerName, victimId, victimName}`,
  `{kind:'hit', targetType:'player'|'npc', targetId, x, z, amount}`,
  `{kind:'message', playerId, text}` (só para aquele jogador: gatilho ou fala de NPC),
  `{kind:'join'|'leave', playerId, name}`.

Persistência: salva terrenos e jogadores (inclusive token, kills, score, aparência); não
salva tiros nem estado momentâneo. `index.js` chama `save()` a cada 10 s e no SIGINT/SIGTERM.

## Protocolo WebSocket (`/ws`, JSON)

Cliente → servidor:
- `{t:'join', name, token?}` — primeira mensagem. Token vem do `localStorage`.
- `{t:'input', mx, mz, angle, fire}` — a cada mudança, no máximo 30/s.
- `{t:'chat', text}` — ≤200 chars.

Servidor → cliente:
- `{t:'welcome', you:{id, token, plotId}, world: staticState()}`
- `{t:'state', ...dynamicState()}` — 20 Hz.
- `{t:'plot', plot}` — terreno alterado.
- `{t:'event', ...evt}` — `message` só vai ao jogador alvo; também `{kind:'chat', name, text}`.
- `{t:'error', message}`

## Servidor HTTP (`server/index.js`)

- `GET /` e estáticos de `client/`.
- `GET /vendor/three/*` → `node_modules/three/build/` (o cliente usa importmap
  `"three": "/vendor/three/three.module.js"`); `GET /vendor/three-addons/*` →
  `node_modules/three/examples/jsm/`.
- `POST /mcp` → `handleMcpRequest(world, req, res)` (com `express.json({limit:'2mb'})`).
  `GET`/`DELETE /mcp` → 405.
- `GET /api/health` → `{ok:true, players, plotsFree}`.
- Exporte `startServer({port, dataFile})` → `{ server, world, close() }` e só inicie
  automaticamente quando o arquivo for o ponto de entrada (para os testes poderem importar).

## Servidor MCP (`server/mcp.js`)

Sem estado: a cada POST cria `McpServer` + `NodeStreamableHTTPServerTransport({sessionIdGenerator: undefined})`,
`await server.connect(transport)`, `await transport.handleRequest(req, res, req.body)`.
Autenticação: `Authorization: Bearer <token do jogador>` (ou `?token=`). Sem token válido → HTTP 401 JSON.
Imports: `McpServer` de `@modelcontextprotocol/server`, transporte de `@modelcontextprotocol/node`, `import * as z from 'zod/v4'`.
O `instructions` do servidor explica à IA, em inglês: o que é o jogo, coordenadas locais,
limites, que deve chamar `get_plot` antes de construir e construir em lotes grandes.

Ferramentas (`registerTool`, todas escopadas ao terreno do dono do token; erro do `World`
vira resultado `isError: true` com a mensagem):

| Ferramenta | Entrada | Faz |
|---|---|---|
| `get_plot` | `{include_blocks?: boolean}` | Limites, tipos de bloco, contagens/limites, NPCs, gatilhos, info; blocos só se pedido. |
| `place_blocks` | `{blocks:[{x,y,z,kind}]}` (≤2000) | Coloca/substitui blocos. |
| `fill_box` | `{x1,y1,z1,x2,y2,z2,kind,hollow?}` | Preenche caixa (paredes, pisos, torres). |
| `remove_box` | `{x1,y1,z1,x2,y2,z2}` | Remove blocos na caixa. |
| `clear_plot` | `{blocks?,npcs?,triggers?}` | Limpa o terreno. |
| `spawn_npc` | campos de `npcDef` sem `id` | Cria NPC. |
| `update_npc` | `{id, ...patch}` | Altera NPC. |
| `remove_npc` | `{id}` | Remove NPC. |
| `create_trigger` | campos de `trigger` sem `id` | Cria zona com efeitos (objetivos, armadilhas, cura, teleporte). |
| `remove_trigger` | `{id}` | Remove gatilho. |
| `set_plot_info` | `{title?, description?, spawn?}` | Nome/descrição do terreno e ponto de nascimento. |
| `set_appearance` | `{color?, shape?, hat?, scale?}` | Personagem do jogador. |
| `get_world` | `{}` | Visão geral: terrenos (dono, título), placar. Só leitura. |

## Cliente (`client/`)

- Three.js por importmap, sem bundler. Câmera em perspectiva, **vista de cima inclinada**
  (≈60° de elevação), seguindo o jogador com suavização; zoom na roda do mouse.
- Qualidade visual: luz direcional com sombras suaves, luz ambiente/hemisfério, névoa leve,
  chão com ruas e terrenos distintos, borda e placa (nome do dono/título) por terreno,
  blocos em `InstancedMesh` com cor por instância, `lava`/`neon` emissivos, `water`/`glass`
  translúcidos. Personagens e NPCs feitos de primitivas conforme `shape`/`kind`/`hat`, com
  nome e barra de vida. Tiros brilhantes, efeito de acerto, interpolação entre snapshots.
- Controles: WASD/setas movem, mouse mira (raycast no chão), botão esquerdo atira, Enter abre chat.
- Interface (português): tela de entrada (nome), vida, placar (kills/pontos), feed de
  abates, mensagens de gatilho/NPC, minimapa, chat e painel **"Conectar minha IA"** com o
  token e comandos prontos para copiar (Claude Code:
  `claude mcp add --transport http mundo-ia <origin>/mcp --header "Authorization: Bearer <token>"`;
  Codex e JSON genérico `mcpServers`), mais exemplos de pedidos ("construa um castelo com
  torres e dois guardas").
- Token e nome ficam no `localStorage`; reconexão automática.
