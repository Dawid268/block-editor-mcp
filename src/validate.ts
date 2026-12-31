import type { Block, Config, Field, Template } from './project.ts';
import { suggest } from './suggest.ts';
import { walk } from './template.ts';

export interface Violation { rule: string; path: string; message: string }

/** Shared with the registry check: a default value has to follow the same rules. */
export function checkValue(field: Field, value: unknown): string | null {
  if (field.type === 'select') {
    const options = field.options ?? [];
    return typeof value === 'string' && options.includes(value) ? null : `"${field.key}" must be one of: ${options.join(', ')}. Got ${JSON.stringify(value)}.`;
  }
  const expected = field.type === 'text' ? 'string' : field.type;
  if (typeof value !== expected) return `"${field.key}" must be a ${expected}. Got ${JSON.stringify(value)}.`;
  if (field.max !== undefined) {
    if (typeof value === 'string' && value.length > field.max) return `"${field.key}" is ${value.length} characters, the limit is ${field.max}.`;
    if (typeof value === 'number' && value > field.max) return `"${field.key}" is ${value}, the limit is ${field.max}.`;
  }
  if (field.min !== undefined && typeof value === 'number' && value < field.min) return `"${field.key}" is ${value}, the minimum is ${field.min}.`;
  return null;
}

/** Everything the editor would reject, found before the template reaches a store. */
export function validateTemplate(template: Template, blocks: Map<string, Block>, config: Config): Violation[] {
  const out: Violation[] = [];
  const ids = new Set<string>();
  for (const [page, root] of Object.entries(template.pages)) {
    for (const { node, path, parent } of walk(root, page)) {
      const add = (rule: string, message: string) => out.push({ rule, path, message });
      if (ids.has(node.id)) add('unique-id', `Id "${node.id}" is used more than once.`);
      ids.add(node.id);

      const parentBlock = parent && blocks.get(parent.type);
      if (parentBlock && parentBlock.accepts !== '*' && !parentBlock.accepts.includes(node.type)) {
        add('nesting', `"${parent.type}" does not accept "${node.type}". It accepts: ${parentBlock.accepts.join(', ') || 'nothing'}.`);
      }

      const block = blocks.get(node.type);
      if (!block) { add('known-block', `"${node.type}" is not an editor block. ${suggest(node.type, [...blocks.keys()])}`); continue; }

      const count = node.children?.length ?? 0;
      if (block.minChildren !== undefined && count < block.minChildren) add('children', `Needs at least ${block.minChildren} children, has ${count}.`);
      if (block.maxChildren !== undefined && count > block.maxChildren) add('children', `Takes at most ${block.maxChildren} children, has ${count}.`);

      const props = node.props ?? {};
      for (const field of block.fields) {
        if (field.required && (props[field.key] === undefined || props[field.key] === '')) add('required', `"${field.key}" is required.`);
      }
      for (const [key, value] of Object.entries(props)) {
        const field = block.fields.find((f) => f.key === key);
        if (!field) { add('known-field', `"${key}" is not a field of "${node.type}". ${suggest(key, block.fields.map((f) => f.key), 'Fields')}`); continue; }
        const problem = checkValue(field, value);
        if (problem) add('value', problem);
        if (typeof value === 'string' && value.includes(config.placeholderMarker)) add('placeholder', `"${key}" still holds sample text (${config.placeholderMarker}).`);
      }
    }
  }
  return out;
}
