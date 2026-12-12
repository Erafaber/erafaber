export const meta = {
  name: 'construir-mundo-ia',
  description: 'Constroi o prototipo Mundo IA: um agente por funcao (modelo e esforco proprios), depois loop de teste e correcao',
  phases: [
    { title: 'Construir', detail: 'um agente por modulo, em paralelo, seguindo SPEC.md' },
    { title: 'Testes e docs', detail: 'testes automatizados e README' },
    { title: 'Integrar', detail: 'loop: testar de ponta a ponta, corrigir, repetir ate passar' },
  ],
}

const ROOT = '/home/gerson/mundo-ia'
const SCRATCH = '/tmp/claude-1000/s/995671660406/scratchpad'

const COMMON = `Project: ${ROOT} (a browser open-world PvP game where each player builds on their plot through their own AI via MCP).
Read ${ROOT}/SPEC.md first: it is the contract between modules written by different agents working IN PARALLEL right now. Follow its names, formats and signatures exactly.
Rules:
- Only create/edit the files you own (listed below). Never edit SPEC.md or another agent's files. If the contract is ambiguous, pick the simplest option and append one line to ${ROOT}/NOTES.md.
- Dependencies are already installed; do not add runtime dependencies. Plain JavaScript ESM, no build step.
- If you start any process, use your own port (given below), a DATA_FILE under ${SCRATCH}, and stop it by its PID when done. Never kill processes you did not start. Do not commit to git.
- Before finishing, verify your own work (at least node --check on every JS file you wrote, plus the checks below) and fix what you find.
- Your final message: a short list of the files you wrote, what you verified, and anything another module must know.`

const ROLES = {
  world:  { model: 'opus',   effort: 'high',   label: 'mundo (simulacao)' },
  mcp:    { model: 'sonnet', effort: 'medium', label: 'servidor MCP' },
  net:    { model: 'sonnet', effort: 'medium', label: 'rede (HTTP + WS)' },
  client: { model: 'opus',   effort: 'high',   label: 'cliente 3D' },
  tests:  { model: 'sonnet', effort: 'medium', label: 'testes' },
  docs:   { model: 'haiku',  effort: 'low',    label: 'README' },
  verify: { model: 'opus',   effort: 'high',   label: 'verificador' },
  fix:    { model: 'opus',   effort: 'medium', label: 'corretor' },
}

const BUILD = [
  { role: 'world', prompt: `You own: server/config.js and server/world.js.
Implement CONFIG, WORLD_SIZE, plotOrigin and the World class exactly as in SPEC.md: players, plot claiming, authoritative movement with block collision, shots, PvP damage/death/respawn/invulnerability, NPC behaviors (idle, wander, patrol, guard, hostile chase/attack, turret), triggers with cooldowns and all effect types, lava damage, strict validation and per-plot limits on every edit method (clear English error messages), debounced 'plot' events, 'event' emissions, and load/save persistence (atomic write).
Keep the tick cheap: use a per-plot solid-tile lookup rebuilt on edit, not a scan of the block list per entity.
Verify with a throwaway script under ${SCRATCH}: join two players, build walls, check collision, shoot until one dies and respawns, hostile NPC attacks a visitor but not the owner, a trigger fires once per cooldown, limits reject, save then load round-trips.` },
  { role: 'mcp', prompt: `You own: server/mcp.js.
Implement handleMcpRequest(world, req, res) exactly as in SPEC.md with every tool in the table, using the v2 MCP SDK (McpServer from '@modelcontextprotocol/server', NodeStreamableHTTPServerTransport from '@modelcontextprotocol/node', zod from 'zod/v4'). Look at the installed packages' type definitions in node_modules/@modelcontextprotocol to confirm the API rather than guessing.
Tool descriptions and the server instructions are written for an AI builder: explain local coordinates (x,z 0..23, y 0..11 up), limits, block kinds, and give building tips (use fill_box for walls/floors, hollow boxes for rooms, leave a doorway, keep the spawn point free). Tool results are compact JSON text. World errors become isError results.
server/world.js is being written by another agent right now: code against the SPEC signatures. To verify, write a small stub world under ${SCRATCH} with the same method names, mount your handler on a throwaway express app on port 3111, and exercise initialize, tools/list and a few tools/call requests with curl or fetch (including the 401 case).` },
  { role: 'net', prompt: `You own: server/index.js.
Implement the HTTP + WebSocket server exactly as in SPEC.md: static client, /vendor/three and /vendor/three-addons, POST /mcp delegating to handleMcpRequest from ./mcp.js, /api/health, the /ws protocol (join, input, chat; welcome, state at TICK_HZ, plot, event with 'message' events routed only to the target player, error), the tick loop with real dt, periodic save and save on SIGINT/SIGTERM, startServer({port, dataFile}) export, auto-start only when run as the entry point. Validate and rate-limit client messages; mark players offline on socket close; one socket per player (a new join with the same token replaces the old socket).
server/world.js and server/mcp.js are being written by other agents right now: code against the SPEC signatures. Print a clear Portuguese startup line with the URL. If those files exist by the time you finish, start the server on port 3112 and check /api/health and a WebSocket join; otherwise verify with node --check.` },
  { role: 'client', prompt: `You own: everything under client/ (index.html, style.css and JS modules, split sensibly, e.g. main.js, net.js, scene.js, entities.js, hud.js).
Implement the Three.js client exactly as in the "Cliente" and "Protocolo WebSocket" sections of SPEC.md. The look matters: this must feel like a polished top-down 3D game, not a debug view. Soft shadows, good lighting and palette, readable characters built from primitives per shape/kind/hat, name tags and health bars, glowing shots, hit flashes, death/respawn feedback, smooth interpolation between 20 Hz snapshots, camera follow with zoom, instanced blocks rebuilt per plot only when that plot changes. All UI text in Portuguese. The "Conectar minha IA" panel must show the player's token and copy-ready commands using window.location.origin.
For the Codex command, check current Codex CLI docs for adding a streamable-HTTP MCP server with a bearer token (use Context7 or the web if you have them); if you cannot confirm it, show the generic mcpServers JSON and say so in NOTES.md rather than inventing flags.
The server is being written by other agents right now. To verify without it, write a tiny mock server under ${SCRATCH} (port 3113) that serves client/, the /vendor routes from node_modules/three, and a /ws that sends a welcome with a few plots containing blocks, NPCs and triggers plus moving state. Then use Playwright with the cached Chromium (npx playwright is fine; ~/.cache/ms-playwright has chromium) to load the page, join, capture console errors and take a screenshot to ${SCRATCH}/client-shot.png, and LOOK at the screenshot with Read to judge the visuals. Fix console errors and anything that looks broken or ugly. If Playwright cannot run, say so plainly in your final message.` },
]

phase('Construir')
const built = await parallel(BUILD.map(b => () =>
  agent(`${COMMON}\n\nYOUR MODULE\n${b.prompt}`, {
    label: ROLES[b.role].label, phase: 'Construir', model: ROLES[b.role].model, effort: ROLES[b.role].effort,
  }).then(r => ({ role: b.role, report: r }))))
const reports = built.filter(Boolean).map(b => `## ${b.role}\n${b.report}`).join('\n\n')
if (built.filter(Boolean).length < BUILD.length) log('Aviso: algum agente de construcao nao terminou; o loop de integracao cobre o que faltar.')

phase('Testes e docs')
await parallel([
  () => agent(`${COMMON}\n\nYOUR MODULE\nYou own: test/*.test.js and the "test" script in package.json (set it to "node --test test/").
All modules now exist. Write node:test tests: world rules (join/claim, collision, shots and PvP kill/respawn, NPC hostility and owner immunity, triggers and cooldown, limits and validation errors, save/load) and an end-to-end test that uses startServer on port 3121 with a temp DATA_FILE: WebSocket join, then real MCP calls over HTTP with the player's token (initialize, tools/list, fill_box, spawn_npc, get_plot) and a check that the WebSocket client receives the 'plot' update. Run npm test. If a test fails because of a bug in a module you do not own, do NOT edit that module and do NOT weaken the test: keep it failing and list the bug precisely in your final message.\n\nBuilder reports:\n${reports}`,
    { label: ROLES.tests.label, phase: 'Testes e docs', model: ROLES.tests.model, effort: ROLES.tests.effort }),
  () => agent(`${COMMON}\n\nYOUR MODULE\nYou own: README.md, written in Brazilian Portuguese, short and practical: what the game is, how to run (npm start, open the URL), controls, how to connect your AI (copy the exact commands shown in the client's "Conectar minha IA" panel: read the client code and NOTES.md, do not invent flags), example requests to give the AI, the list of MCP tools, per-plot limits, project layout, and a short "proximos passos" list (deploy/accounts, sandboxed scripting, more PvP modes). Read the real code so every statement is true.`,
    { label: ROLES.docs.label, phase: 'Testes e docs', model: ROLES.docs.model, effort: ROLES.docs.effort }),
])

phase('Integrar')
const VERDICT = { type: 'object', required: ['ok', 'summary', 'problems'], properties: {
  ok: { type: 'boolean' }, summary: { type: 'string' },
  problems: { type: 'array', items: { type: 'object', required: ['file', 'severity', 'description'], properties: {
    file: { type: 'string' }, severity: { type: 'string', enum: ['blocker', 'major', 'minor'] }, description: { type: 'string' } } } },
  screenshot: { type: 'string' } } }

const MAX_ROUNDS = 3
let verdict = null
let round = 0
const history = []
while (round < MAX_ROUNDS) {
  round++
  verdict = await agent(`Project: ${ROOT}. Read SPEC.md. You are the integration verifier (round ${round}). Do NOT edit project files; only report.
Check the real thing end to end, using port 3130 and DATA_FILE under ${SCRATCH} (stop what you start, by PID; never kill other processes):
1. npm test — report every failure with its cause.
2. Start the server; /api/health; WebSocket join of two players; movement input moves the player and walls block it; shooting damages and kills, respawn works.
3. MCP over HTTP with a player's token: initialize, tools/list (all 13 tools in SPEC), build something real (a small house with fill_box hollow + doorway, a hostile guard NPC, a heal trigger, set_plot_info, set_appearance), and confirm the other player's socket receives the plot update and the NPC attacks the visitor but not the owner. 401 without a token; a player cannot affect another plot.
4. Browser: with Playwright and the cached Chromium, open the game, join, move and shoot, open the "Conectar minha IA" panel, collect console errors, save a screenshot to ${SCRATCH}/integracao-${round}.png and LOOK at it with Read: is the scene rendered, lit, readable, and does it look like a polished top-down 3D game? Report visual defects concretely.
5. Read the code for contract mismatches between modules (SPEC vs world.js vs mcp.js vs index.js vs client), crashes on bad input, and anything a malicious MCP client or WebSocket client could do beyond its own plot.
ok is true only when there is no blocker or major problem. List every problem with file and a precise description a fixer can act on.${history.length ? `\n\nPrevious rounds (check these were really fixed):\n${history.join('\n')}` : ''}`,
    { label: `${ROLES.verify.label} #${round}`, phase: 'Integrar', model: ROLES.verify.model, effort: ROLES.verify.effort, schema: VERDICT })
  if (!verdict) { log(`Rodada ${round}: verificador nao retornou resultado.`); break }
  const serious = verdict.problems.filter(p => p.severity !== 'minor')
  log(`Rodada ${round}: ${verdict.ok ? 'passou' : 'falhou'} — ${serious.length} problema(s) serio(s), ${verdict.problems.length - serious.length} menor(es).`)
  if (verdict.ok && verdict.problems.length === 0) break
  if (verdict.ok && round > 1) break
  const fixReport = await agent(`Project: ${ROOT}. Read SPEC.md. You are the fixer. The integration verifier found the problems below. Fix every one at its root cause in the right file (you may edit any project file except SPEC.md; never weaken or delete a test to make it pass). Then run npm test and re-check each fix yourself (use port 3131 and a DATA_FILE under ${SCRATCH}; stop what you start by PID). Do not commit. Final message: per problem, fixed / not fixed and why.\n\nProblems:\n${JSON.stringify(verdict.problems, null, 1)}`,
    { label: `${ROLES.fix.label} #${round}`, phase: 'Integrar', model: ROLES.fix.model, effort: ROLES.fix.effort })
  history.push(`Round ${round} problems: ${JSON.stringify(verdict.problems)}\nRound ${round} fixer report: ${fixReport}`)
  if (round === MAX_ROUNDS) {
    log(`Limite de ${MAX_ROUNDS} rodadas atingido: as correcoes da ultima rodada nao foram re-verificadas.`)
    verdict = { ...verdict, unverifiedFixes: true, lastFixReport: fixReport }
  }
}
return { rounds: round, verdict, builders: built.filter(Boolean).map(b => b.role) }
