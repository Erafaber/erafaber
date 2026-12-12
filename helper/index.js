#!/usr/bin/env node
// The Erafaber helper: a stdio MCP server that an AI client (Claude Code, Codex, any MCP client)
// launches, linking the AI to the player's open game tab (docs/plan/stage2.md "The AI helper").
//
//   node helper/index.js [--port N] [--ports A-B] [--origin URL]... [--dev-origins]
//
// It listens for the tab on 127.0.0.1 only, on the first free port of 47800-47809 (the range the
// tab scans), or exactly on --port N (the player then enters N in the game). --ports A-B changes
// the range. Allowed page origins: the published site; --origin URL and ERAFABER_ORIGINS (comma
// list) add more; --dev-origins adds http(s)://localhost, 127.0.0.1 and [::1] on any port (the
// game served from this computer: serve:site, development). Logs go to stderr: stdout carries MCP.
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { TabLink } from './link.js';
import { parseArgs } from './args.js';
import { buildHelperServer } from './mcp.js';

const log = (line) => process.stderr.write(`erafaber-helper: ${line}\n`);

function usage(msg) {
  if (msg) log(msg);
  process.stderr.write('usage: node helper/index.js [--port N] [--ports A-B] [--origin URL]... [--dev-origins]\n');
  process.exit(2);
}

async function main() {
  let opts;
  try { opts = parseArgs(process.argv.slice(2), process.env); } catch (err) { usage(err.message); }
  const link = new TabLink({ ...opts, log });
  try { await link.listen(); } catch (err) { log(err.message); process.exit(1); }
  log(`listening for the game tab on 127.0.0.1:${link.port}`);
  const server = buildHelperServer(link);
  const transport = new StdioServerTransport();
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await link.close().catch(() => {});
    process.exit(0);
  };
  transport.onclose = () => { stop(); };   // the AI client closed stdin: the helper's job is over
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  await server.connect(transport);   // keeps our onclose and calls it after its own
}

main();
