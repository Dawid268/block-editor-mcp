// How much text does each answer cost the model? Compares the raw JSON with what the tools return.
import { describeBlock } from '../src/blocks.ts';
import { loadBlocks, loadTemplate, templateIds } from '../src/project.ts';
import { outlineTemplate } from '../src/template.ts';
import { render } from '../src/tools.ts';

const blocks = loadBlocks();
const row = (name: string, raw: unknown, answer: unknown) => {
  const before = JSON.stringify(raw).length;
  const after = render(answer).length;
  console.log(`${name.padEnd(34)} ${String(before).padStart(6)} ${String(after).padStart(6)}  ${Math.round((after / before - 1) * 100)}%`);
};
console.log(`${'answer (characters)'.padEnd(34)} ${'raw'.padStart(6)} ${'tool'.padStart(6)}`);
for (const [type, block] of blocks) row(`describe_block ${type}`, block, describeBlock(blocks, type));
row('describe_block section, "color"', blocks.get('section'), describeBlock(blocks, 'section', { search: 'color' }));
for (const id of templateIds()) row(`outline_template ${id}`, loadTemplate(id), outlineTemplate(loadTemplate(id)));
