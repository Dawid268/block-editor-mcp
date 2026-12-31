#!/usr/bin/env node
// Same tools without an MCP client: block-editor <tool> ['{"json":"args"}']
import { cpSync, existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { TOOLS, execute } from './tools.ts';

const [name, json = '{}'] = process.argv.slice(2);

function fail(message: string): never {
  console.error(message);
  process.exit(2);
}

if (!name || name === '--help') {
  console.log(`Usage: block-editor <tool> ['{"key":"value"}']\n       block-editor init <folder>   copy the example project to a new folder\n\n${TOOLS.map((t) => `  ${t.name.padEnd(18)} ${t.description}`).join('\n')}`);
  process.exit(name ? 0 : 2);
}
if (name === 'init') {
  const folder = process.argv[3];
  if (!folder) fail('Usage: block-editor init <folder>');
  if (existsSync(folder) && readdirSync(folder).length > 0) fail(`"${folder}" is not empty. Nothing was written.`);
  cpSync(fileURLToPath(new URL('../example', import.meta.url)), folder, { recursive: true });
  console.log(`Created ${resolve(folder)}\nNext: describe your blocks in registry.json and set BLOCK_EDITOR_PROJECT to this folder.`);
  process.exit(0);
}
const tool = TOOLS.find((t) => t.name === name) ?? fail(`Unknown tool "${name}". Tools: ${TOOLS.map((t) => t.name).join(', ')}`);

let raw: unknown;
try { raw = JSON.parse(json); } catch { fail('Arguments must be valid JSON.'); }
const parsed = z.strictObject(tool.shape).safeParse(raw);
if (!parsed.success) fail(`Wrong arguments: ${parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ')}`);

const { text, threw, exitCode } = await execute(tool, parsed.data);
(threw ? console.error : console.log)(text);
process.exitCode = exitCode;
