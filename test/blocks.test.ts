import assert from 'node:assert/strict';
import test from 'node:test';
import { describeBlock, listBlocks } from '../src/blocks.ts';
import { loadBlocks, loadTemplate } from '../src/project.ts';
import { outlineTemplate } from '../src/template.ts';
import { readFileSync } from 'node:fs';
import { schemas, toFile } from '../scripts/build-schemas.ts';
import { render } from '../src/tools.ts';

const blocks = loadBlocks();

test('list_blocks says what every block accepts', () => {
  const rows = listBlocks(blocks);
  assert.equal(rows.find((r) => r.type === 'section')?.children, 'any');
  assert.equal(rows.find((r) => r.type === 'button')?.children, 'none');
  assert.equal(rows.find((r) => r.type === 'grid')?.children, 'product-card, image, quote');
});

test('describe_block is short by default and full for one field', () => {
  assert.doesNotMatch(render(describeBlock(blocks, 'heading')), /help|label":/);
  assert.match(render(describeBlock(blocks, 'heading', { field: 'text' })), /"max":90.*"help"/);
});

test('describe_block search looks at key, label and group', () => {
  const found = (search: string) => (describeBlock(blocks, 'section', { search }) as { found: { key: string }[] }).found.map((f) => f.key);
  assert.deepEqual(found('padding'), ['paddingTop', 'paddingBottom']);
  assert.deepEqual(found('Space above'), ['paddingTop']);
  assert.deepEqual(found('colors'), ['background']);
});

test('errors say what to try next', () => {
  assert.throws(() => describeBlock(blocks, 'card'), /Similar: product-card/);
  assert.throws(() => describeBlock(blocks, 'buton'), /Similar: button\.$/);
  assert.throws(() => describeBlock(blocks, 'zzz'), /Available: section, grid/);
  assert.throws(() => describeBlock(blocks, 'button', { field: 'colour' }), /Fields: text, link, variant/);
  assert.throws(() => describeBlock(blocks, 'button', { field: 'text', search: 'x' }), /not both/);
});

test('outline_template cuts long texts and search returns paths', () => {
  const zine = loadTemplate('zine');
  const text = render(outlineTemplate(zine));
  assert.match(text, /…\(66\)/);
  assert.ok(text.length < JSON.stringify(zine).length);
  assert.deepEqual((outlineTemplate(zine, 'night trams') as { hits: string[] }).hits, ['home > section#z-top > heading#z-title']);
  assert.equal((outlineTemplate(zine, 'product-card') as { hits: string[] }).hits.length, 3);
});

test('a template id can never leave the templates folder', () => {
  for (const id of ['../registry', '../../package', '/etc/passwd', 'ZINE', '']) assert.throws(() => loadTemplate(id), /No template/, id);
});

test('published JSON Schemas match the code (npm run schemas)', () => {
  for (const [name, schema] of Object.entries(schemas)) {
    assert.equal(readFileSync(new URL(`../schema/${name}.json`, import.meta.url), 'utf8'), toFile(schema), name);
  }
});
