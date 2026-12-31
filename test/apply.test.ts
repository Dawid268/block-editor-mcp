import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyTemplate, assertStoreAllowed } from '../src/apply.ts';
import { loadBlocks, loadConfig, loadTemplate, type Template } from '../src/project.ts';
import { fileTarget } from '../src/target.ts';
import { validateTemplate } from '../src/validate.ts';

const EXAMPLE = fileURLToPath(new URL('../example', import.meta.url));
const config = loadConfig(EXAMPLE);
const blocks = loadBlocks(EXAMPLE);

function project(t: { after: (fn: () => void) => void }) {
  const dir = mkdtempSync(join(tmpdir(), 'block-editor-'));
  cpSync(EXAMPLE, dir, { recursive: true });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { dir, store: (slug: string) => readFileSync(join(dir, 'stores', `${slug}.json`), 'utf8') };
}

const home = (node: Template['pages'][string]): Template => ({ id: 't', name: 'T', pages: { home: node } });
const rules = (t: Template) => validateTemplate(t, blocks, config).map((v) => v.rule);

test('a valid template has no violations, the broken example hits every rule', () => {
  assert.deepEqual(rules(loadTemplate('zine', EXAMPLE)), []);
  assert.deepEqual([...new Set(rules(loadTemplate('workshop', EXAMPLE)))].sort(), ['children', 'known-block', 'known-field', 'nesting', 'placeholder', 'required', 'unique-id', 'value']);
});

test('limits and value types are checked', () => {
  const heading = (props: Record<string, unknown>) => rules(home({ id: 'a', type: 'heading', props }));
  assert.deepEqual(heading({ text: 'x'.repeat(90) }), []);
  assert.deepEqual(heading({ text: 'x'.repeat(91) }), ['value']);
  assert.deepEqual(heading({ text: 5 }), ['value']);
  assert.deepEqual(heading({ text: '' }), ['required']);
});

test('unknown blocks do not hide problems deeper in the tree', () => {
  assert.deepEqual(rules(home({ id: 'a', type: 'tabs', children: [{ id: 'b', type: 'heading' }] })), ['known-block', 'required']);
});

test('only test stores are allowed and the denied list wins', () => {
  for (const slug of ['test-zine', 'demo-books']) assert.doesNotThrow(() => assertStoreAllowed(slug, config), slug);
  for (const slug of ['bookshop-live', 'demo-live', 'bookshop', 'my-test-shop', '../test-zine', 'TEST-zine', '']) {
    assert.throws(() => assertStoreAllowed(slug, config), /Refused/, slug);
  }
});

test('apply_template replaces the pages of a test store and leaves no temp or lock files', async (t) => {
  const p = project(t);
  const result = await applyTemplate({ template: 'zine', store: 'test-zine' }, p.dir);
  assert.equal(result.ok, true);
  const saved = JSON.parse(p.store('test-zine'));
  assert.equal(saved.version, 2);
  assert.deepEqual(saved.pages, loadTemplate('zine', p.dir).pages);
  assert.deepEqual(readdirSync(join(p.dir, 'stores')).sort(), ['bookshop-live.json', 'demo-books.json', 'test-zine.json']);
});

test('an invalid template, a dry run and a refusal all leave the store untouched', async (t) => {
  const p = project(t);
  const before = p.store('test-zine');
  const live = p.store('bookshop-live');
  const invalid = await applyTemplate({ template: 'workshop', store: 'test-zine' }, p.dir);
  assert.equal(invalid.ok, false);
  assert.equal((await applyTemplate({ template: 'zine', store: 'test-zine', dryRun: true }, p.dir)).ok, true);
  await assert.rejects(applyTemplate({ template: 'zine', store: 'bookshop-live' }, p.dir), /denied list/);
  await assert.rejects(applyTemplate({ template: 'zine', store: 'test-new' }, p.dir), /never creates stores/);
  assert.equal(p.store('test-zine'), before);
  assert.equal(p.store('bookshop-live'), live);
});

test('a broken project file is reported with its path', (t) => {
  const p = project(t);
  writeFileSync(join(p.dir, 'registry.json'), '{"blocks":[{"type":"x"}]}');
  assert.throws(() => loadBlocks(p.dir), /block registry has the wrong shape .* at "blocks\.0\./);
});

test('a registry that contradicts itself is refused', (t) => {
  const p = project(t);
  const registry = (blocks: unknown[]) => writeFileSync(join(p.dir, 'registry.json'), JSON.stringify({ blocks }));
  registry([{ type: 'a', label: 'A', accepts: ['ghost'], fields: [] }]);
  assert.throws(() => loadBlocks(p.dir), /"a" accepts "ghost", which does not exist/);
  registry([{ type: 'a', label: 'A', accepts: '*', fields: [{ key: 'size', label: 'Size', type: 'select', default: 'xl', options: ['s', 'm'] }] }]);
  assert.throws(() => loadBlocks(p.dir), /The default of a\.size is wrong/);
});

test('a store changed in the meantime is not overwritten', async (t) => {
  const p = project(t);
  const target = fileTarget(p.dir);
  await target.write('test-zine', { version: 2, template: 'someone-else', pages: {} }, 1);
  await assert.rejects(target.write('test-zine', { version: 2, template: 'zine', pages: {} }, 1), /changed by someone else/);
  assert.equal(JSON.parse(p.store('test-zine')).template, 'someone-else');
});

test('a store locked by another process is left alone', async (t) => {
  const p = project(t);
  const before = p.store('test-zine');
  writeFileSync(join(p.dir, 'stores', 'test-zine.json.lock'), '');
  await assert.rejects(applyTemplate({ template: 'zine', store: 'test-zine' }, p.dir), /being written by another process/);
  assert.equal(p.store('test-zine'), before);
});

test('the HTTP example target reads, writes and reports a conflict', async (t) => {
  const p = project(t);
  let stored = { version: 4, template: null as string | null, pages: {} };
  let bumpBeforeWrite = false;
  const requests: string[] = [];
  const server = createServer(async (req, res) => {
    requests.push(`${req.method} ${req.url}`);
    if (req.url !== '/stores/demo-books') { res.writeHead(404).end(); return; }
    if (req.method === 'GET') { res.end(JSON.stringify(stored)); return; }
    if (bumpBeforeWrite) stored = { ...stored, version: stored.version + 1 };
    if (req.headers['if-match'] !== `"${stored.version}"`) { res.writeHead(412).end(); return; }
    let body = '';
    for await (const chunk of req) body += chunk;
    stored = JSON.parse(body);
    res.writeHead(204).end();
  });
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
  process.env.STORE_API_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  t.after(() => { server.close(); delete process.env.STORE_API_URL; });
  writeFileSync(join(p.dir, 'editor.config.json'), JSON.stringify({ ...config, target: 'http-target.mjs' }));

  const result = await applyTemplate({ template: 'zine', store: 'demo-books' }, p.dir);
  assert.equal(result.ok && result.version, 5);
  assert.equal(stored.template, 'zine');
  bumpBeforeWrite = true;
  await assert.rejects(applyTemplate({ template: 'zine', store: 'demo-books' }, p.dir), /changed by someone else/);
  await assert.rejects(applyTemplate({ template: 'zine', store: 'demo-none' }, p.dir), /never creates stores/);

  requests.length = 0;
  await assert.rejects(applyTemplate({ template: 'zine', store: 'bookshop-live' }, p.dir), /denied list/);
  assert.deepEqual(requests, []);
});

test('a target outside the project folder is refused', async (t) => {
  const p = project(t);
  writeFileSync(join(p.dir, 'editor.config.json'), JSON.stringify({ ...config, target: '../evil.mjs' }));
  await assert.rejects(applyTemplate({ template: 'zine', store: 'test-zine' }, p.dir), /inside the project folder/);
});
