#!/usr/bin/env node
/**
 * FORGE FOR CLAUDE — the program Claude's app runs (extension « .mcpb »): it gives Claude Forge's tools and hands each
 * request to the open Forge page (relay.mjs). Official MCP kit (@modelcontextprotocol/server, Apache 2.0), bundled in one
 * file by scripts/claude-extension.mjs. Standard output belongs to the protocol: anything else is written to the error output.
 */
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createRelay } from './relay.mjs';
import { METHOD, PROMPT, TOOLS } from './tools.mjs';

const VERSION = process.env.FORGE_CLAUDE_VERSION || globalThis.__FORGE_CLAUDE_VERSION__ || '0.0.0';
const extra = (process.env.FORGE_CLAUDE_ORIGINS || '').split(',').filter(Boolean);
const relay = createRelay({ port: Number(process.env.FORGE_CLAUDE_PORT) || 7879, version: VERSION, ...(extra.length ? { origins: extra } : {}) });
void relay.listen();

/** a long job is followed here until it ends, or for as long as Claude's app waits for an answer: fewer calls for Claude to make */
const FOLLOW = { ms: Number(process.env.FORGE_CLAUDE_FOLLOW) || 40_000, every: 1500 };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function answer(name, args) {
  const end = Date.now() + FOLLOW.ms; let r = await relay.call(name, args);
  if (name === 'forge_etat' ? args.attendre : name === 'forge_preparer' || name === 'forge_monter')
    while (r.encore && Date.now() + FOLLOW.every < end) {
      await wait(FOLLOW.every);
      // in the middle of a long calculation the page answers late: what was last known is given back in time
      const next = await Promise.race([relay.call('forge_etat', {}), wait(end - Date.now())]);
      if (!next) break;
      r = next;
    }
  return { content: r.content, ...(r.isError ? { isError: true } : {}) };
}
function create() {
  const server = new McpServer({ name: 'forge', title: 'Forge', version: VERSION }, { instructions: METHOD });
  for (const t of TOOLS) server.registerTool(t.name, { title: t.title, description: t.description, inputSchema: t.input, annotations: { title: t.title, ...t.annotations } }, (args) => answer(t.name, args));
  server.registerPrompt(PROMPT.name, { title: PROMPT.title, description: PROMPT.description }, () => ({ messages: [{ role: 'user', content: { type: 'text', text: PROMPT.text } }] }));
  return server;
}
const link = serveStdio(create, { onerror: (e) => console.error('[forge]', e?.message ?? e) });
// Claude's app closed: nothing stays behind
const stop = () => { relay.close(); void Promise.resolve(link.close?.()).catch(() => {}).finally(() => process.exit(0)); setTimeout(() => process.exit(0), 500).unref(); };
process.stdin.on('end', stop); process.stdin.on('close', stop); process.on('SIGTERM', stop); process.on('SIGINT', stop);
