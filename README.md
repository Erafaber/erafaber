# Mundo IA

Mundo aberto PvP no navegador. Cada jogador recebe um terreno de 24×24 tiles no mundo (grade de 5×5 terrenos, até 25 jogadores) e constrói nele usando a **própria IA** (Claude Code, Codex ou qualquer cliente MCP). Os visitantes andam, exploram, lutam e jogam dentro do que você construiu.

Tudo que a IA cria é declarativo: blocos, NPCs com comportamentos prontos e gatilhos com efeitos pré-definidos. Nenhum código executável vai ao servidor, e o servidor valida e limita tudo.

## Como rodar

Requisito: Node.js com suporte a ESM (o projeto usa `"type": "module"`).

```bash
npm install
npm start
```

Abra **http://localhost:3000** no navegador. Use a variável `PORT` para outra porta. Os dados ficam em `data/world.json`; use `DATA_FILE` para outro arquivo.

Para desenvolvimento, `npm run dev` reinicia o servidor a cada alteração.

Variáveis de ambiente opcionais (limites contra abuso):

| Variável | Padrão | O que faz |
|---|---|---|
| `MAX_PLAYERS_PER_IP` | 3 | Quantos jogadores um mesmo endereço pode ter criado (e que ainda existem). Quem já tem token salvo sempre volta. |
| `NEW_PLAYERS_PER_MINUTE` | 3 | Quantos jogadores novos um mesmo endereço pode criar por minuto. |
| `IDLE_PLOT_MINUTES` | 30 | Depois desse tempo offline, o terreno vazio (sem blocos, NPCs nem gatilhos) de um jogador é liberado. |
| `MAX_CONNECTIONS_PER_IP` | 20 | WebSockets abertos ao mesmo tempo por endereço. |
| `TRUST_PROXY` | desligado | Use `TRUST_PROXY=1` atrás de proxy reverso ou túnel (nginx, ngrok, Cloudflare Tunnel): os limites por endereço passam a usar o 1º endereço do cabeçalho `X-Forwarded-For`. Sem isso, todos os visitantes parecem ter o IP do proxy. Só ligue se o servidor não estiver exposto diretamente, senão o cabeçalho pode ser forjado. |

Endereços IPv6 são agrupados por /64. Para testar com vários perfis de navegador na mesma máquina, aumente os limites, por exemplo `MAX_PLAYERS_PER_IP=10 NEW_PLAYERS_PER_MINUTE=10 npm start`.

Cada conexão pode mandar até 60 mensagens por segundo (acima disso só o comando de movimento mais recente vale). Acima de 200 por segundo a conexão é encerrada.

## Como jogar

1. Digite seu nome e clique em **Entrar no mundo**. Você recebe um terreno livre.
2. Clique em **✦ Conectar minha IA** para ver seu token e os comandos de conexão (veja abaixo).
3. Peça à sua IA para construir. Os visitantes entram pelo seu terreno.

Controles:

- **WASD** ou **setas**: mover
- **Mouse**: mirar (o personagem olha para o ponto do chão sob o cursor)
- **Botão esquerdo**: atirar
- **Roda do mouse**: zoom
- **Enter**: abrir o chat (o chat é global)

Seu nome e token ficam salvos no navegador, então ao reabrir a página você entra direto no mesmo personagem. Só uma aba pode estar conectada por personagem; abrir outra aba encerra a primeira.

## Conectar sua IA

O token é a sua identidade: não o compartilhe. Os comandos abaixo são os exatos que o painel **Conectar minha IA** mostra (substitua `<token>` pelo seu token, ou copie direto do painel).

**Claude Code:**

```bash
claude mcp add --transport http mundo-ia http://localhost:3000/mcp --header "Authorization: Bearer <token>"
```

**Codex CLI:**

```bash
export MUNDO_IA_TOKEN="<token>"
codex mcp add mundo-ia --url http://localhost:3000/mcp --bearer-token-env-var MUNDO_IA_TOKEN
```

**Outros clientes MCP** (configuração JSON `mcpServers`):

```json
{
  "mcpServers": {
    "mundo-ia": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

Se o cliente não aceitar cabeçalhos, use a URL com o token como parâmetro: `http://localhost:3000/mcp?token=<token>`.

A URL base é a origem da página do jogo (no seu caso, `http://localhost:3000`).

## Exemplos de pedidos para a sua IA

- “Construa um castelo com torres e dois guardas.”
- “Faça um labirinto de pedra com um prêmio de 50 pontos no centro.”
- “Crie um lago com uma ilha no meio e um slime amigável que diz olá.”
- “Monte uma arena com lava nas bordas e uma zona de cura no meio.”
- “Deixe meu personagem um robô dourado com coroa.”

## Ferramentas MCP

Todas as ferramentas atuam somente no seu terreno, usando coordenadas locais (x e z de 0 a 23, y de 0 a 11).

| Ferramenta | Para que serve |
|---|---|
| `get_plot` | Vê limites, contagens, NPCs, gatilhos e informações do terreno. Use `include_blocks: true` para listar os blocos. |
| `place_blocks` | Coloca ou substitui blocos individuais (até 2000 por chamada). |
| `fill_box` | Preenche uma caixa com um tipo de bloco. Com `hollow: true`, cria só a casca (prédios, salas). |
| `remove_box` | Remove blocos numa caixa (portas, janelas, limpeza). |
| `clear_plot` | Limpa blocos, NPCs e/ou gatilhos do terreno. Destrutivo. |
| `spawn_npc` | Cria um NPC (humanoide, slime, torre ou animal) com comportamento pré-definido. |
| `update_npc` | Altera um NPC pelo id. |
| `remove_npc` | Remove um NPC pelo id. |
| `create_trigger` | Cria uma zona no chão com efeitos: cura, dano, teleporte, mensagem, pontos ou velocidade. |
| `remove_trigger` | Remove um gatilho pelo id. |
| `set_plot_info` | Define título, descrição e ponto de nascimento (spawn) do terreno. |
| `set_appearance` | Personaliza seu personagem: cor, forma, chapéu e tamanho. |
| `get_world` | Visão geral (somente leitura): terrenos, donos e placar. |

## Limites por terreno

- Terreno de 24×24 tiles; blocos de altura 0 a 11.
- Até **6000 blocos**.
- Até **12 NPCs**.
- Até **16 gatilhos**.
- Até **2000 blocos** por chamada de `place_blocks`.
- Um tiro é bloqueado por blocos sólidos (y 0 e 1). `water` e `lava` não bloqueiam; `lava` causa dano a quem estiver em cima.

## Estrutura do projeto

```
server/
  config.js   constantes compartilhadas (tamanho do mundo, limites, tipos de bloco)
  world.js    estado do mundo, simulação, edição de terrenos e persistência
  mcp.js      servidor MCP (ferramentas e autenticação por token)
  index.js    Express, WebSocket e laço de simulação
client/
  index.html, style.css   tela, HUD e painel "Conectar minha IA"
  main.js, scene.js, entities.js, models.js, net.js, hud.js   cliente Three.js
test/         testes com node:test (ainda sem script "test" no package.json)
SPEC.md       contrato entre os módulos
NOTES.md      decisões de implementação
data/         dados salvos (world.json), criado na primeira execução
```

## Próximos passos

- Publicar em uma hospedagem, com contas de jogador em vez de tokens soltos.
- Script sandbox: permitir lógica personalizada com execução isolada, sem perder a segurança declarativa atual.
- Mais modos de PvP (equipes, objetivos por tempo, arenas com regras próprias).
