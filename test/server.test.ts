import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

function project() {
  const dir = mkdtempSync(join(tmpdir(), 'block-editor-'));
  cpSync(path('../example'), dir, { recursive: true });
  return dir;
}

test('MCP over stdio: tools, annotations, errors and a real change', async () => {
  const dir = project();
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [path('../src/server.ts')], env: { ...process.env as Record<string, string>, BLOCK_EDITOR_PROJECT: dir },
  }));
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args });
    return { isError: r.isError === true, text: (r.content as { text: string }[])[0]!.text };
  };
  try {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.filter((t) => t.annotations?.destructiveHint).map((t) => t.name), ['apply_template']);
    assert.equal(tools.filter((t) => t.annotations?.readOnlyHint).length, tools.length - 1);
    assert.match(client.getInstructions() ?? '', /validate_template/);

    // A misspelled argument is reported, not ignored.
    const typo = await call('describe_block', { type: 'button', serach: 'text' });
    assert.equal(typo.isError, true);
    assert.match(typo.text, /serach/);

    // Violations are a normal answer. A failed action is an error the agent cannot miss.
    const found = await call('validate_template', { template: 'workshop' });
    assert.equal(found.isError, false);
    assert.match(found.text, /^ok: false/);
    const failed = await call('apply_template', { template: 'workshop', store: 'test-zine' });
    assert.equal(failed.isError, true);
    assert.match(failed.text, /The store was not changed/);
    const refused = await call('apply_template', { template: 'zine', store: 'bookshop-live' });
    assert.equal(refused.isError, true);
    assert.match(refused.text, /Refused/);

    const done = await call('apply_template', { template: 'zine', store: 'test-zine' });
    assert.equal(done.isError, false);
    assert.equal(JSON.parse(readFileSync(join(dir, 'stores', 'test-zine.json'), 'utf8')).template, 'zine');
  } finally {
    await client.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI exit codes: 0 fine, 1 violations or refusal, 2 wrong arguments', () => {
  const run = (...args: string[]) => spawnSync(process.execPath, [path('../src/cli.ts'), ...args], { encoding: 'utf8' });
  assert.equal(run('validate_template', '{"template":"zine"}').status, 0);
  const violations = run('validate_template', '{"template":"workshop"}');
  assert.equal(violations.status, 1);
  assert.match(violations.stdout, /known-block/);
  const refused = run('apply_template', '{"template":"zine","store":"bookshop-live"}');
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /Refused/);
  assert.equal(run('describe_block', '{"typ":"button"}').status, 2);
  assert.equal(run('nope').status, 2);
});

test('init creates a working project and never writes into a folder with files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'block-editor-'));
  const run = (args: string[], project?: string) => spawnSync(process.execPath, [path('../src/cli.ts'), ...args], { encoding: 'utf8', env: { ...process.env, ...(project ? { BLOCK_EDITOR_PROJECT: project } : {}) } });
  try {
    const mine = join(dir, 'mine');
    assert.equal(run(['init', mine]).status, 0);
    assert.match(run(['list_templates'], mine).stdout, /zine/);
    const again = run(['init', mine]);
    assert.equal(again.status, 2);
    assert.match(again.stderr, /not empty/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
