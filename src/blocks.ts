import { UsageError } from './errors.ts';
import type { Block, Field } from './project.ts';
import { suggest } from './suggest.ts';

export function listBlocks(blocks: Map<string, Block>) {
  return [...blocks.values()].map((b) => ({
    type: b.type,
    label: b.label,
    children: b.accepts === '*' ? 'any' : b.accepts.join(', ') || 'none',
  }));
}

/** What an agent needs to set a field. Labels, limits and help come only when it asks for one field. */
function compact(f: Field) {
  return {
    key: f.key,
    type: f.type,
    ...(f.default !== undefined ? { default: f.default } : {}),
    ...(f.options ? { options: f.options } : {}),
    ...(f.required ? { required: true } : {}),
  };
}

function getBlock(blocks: Map<string, Block>, type: string): Block {
  const block = blocks.get(type);
  if (block) return block;
  throw new UsageError(`No block "${type}". ${suggest(type, [...blocks.keys()])}`);
}

export function describeBlock(blocks: Map<string, Block>, type: string, opts: { field?: string; search?: string } = {}) {
  const block = getBlock(blocks, type);
  if (opts.field && opts.search) throw new UsageError('Use "field" or "search", not both.');
  if (opts.field) {
    const field = block.fields.find((f) => f.key === opts.field);
    if (!field) throw new UsageError(`Block "${type}" has no field "${opts.field}". ${suggest(opts.field, block.fields.map((f) => f.key), 'Fields')}`);
    return { type, field };
  }
  if (opts.search) {
    const q = opts.search.toLowerCase();
    const found = block.fields.filter((f) => [f.key, f.label, f.group].some((v) => v?.toLowerCase().includes(q)));
    return { type, search: opts.search, found: found.map(compact) };
  }
  return {
    type,
    label: block.label,
    children: { accepts: block.accepts, min: block.minChildren, max: block.maxChildren },
    fields: block.fields.map(compact),
  };
}
