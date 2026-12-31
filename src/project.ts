// A project is a folder: registry.json, editor.config.json, templates/*.json, stores/*.json.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { UsageError } from './errors.ts';
import { suggest } from './suggest.ts';
import { checkValue } from './validate.ts';

const FieldSchema = z.object({
  key: z.string(),
  label: z.string(),
  group: z.string().optional(),
  type: z.enum(['text', 'number', 'boolean', 'select']),
  default: z.union([z.string(), z.number(), z.boolean()]).optional(),
  options: z.array(z.string()).optional(),
  required: z.boolean().optional(),
  max: z.number().optional().describe('Most characters for text, highest value for number.'),
  min: z.number().optional().describe('Lowest value for number.'),
  help: z.string().optional(),
});

const BlockSchema = z.object({
  type: z.string(),
  label: z.string(),
  accepts: z.union([z.literal('*'), z.array(z.string())]),
  minChildren: z.number().int().optional(),
  maxChildren: z.number().int().optional(),
  fields: z.array(FieldSchema),
});

export const RegistrySchema = z.object({ blocks: z.array(BlockSchema) });

export const ConfigSchema = z.object({
  placeholderMarker: z.string().min(1).describe('Text that marks unfinished content, for example "SAMPLE:".'),
  allowedStores: z.array(z.string()).min(1).describe('Slugs apply_template may change. "*" matches any text.'),
  deniedStores: z.array(z.string()).describe('Checked first. Wins over allowedStores.'),
  target: z.string().optional().describe('Module in the project folder that reads and writes stores. Default: JSON files in stores/.'),
});

export type Field = z.infer<typeof FieldSchema>;
export type Block = z.infer<typeof BlockSchema>;
export type Config = z.infer<typeof ConfigSchema>;

export interface TemplateNode {
  id: string;
  type: string;
  props?: Record<string, unknown>;
  children?: TemplateNode[];
}

const NodeSchema: z.ZodType<TemplateNode> = z.lazy(() => z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  props: z.record(z.string(), z.unknown()).optional(),
  children: z.array(NodeSchema).optional(),
}));

export const TemplateSchema = z.object({ name: z.string(), pages: z.record(z.string(), NodeSchema) });
export type Template = z.infer<typeof TemplateSchema> & { id: string };

const ID = /^[a-z0-9][a-z0-9-]{0,60}$/;

export function projectDir(): string {
  return resolve(process.env.BLOCK_EDITOR_PROJECT ?? fileURLToPath(new URL('../example', import.meta.url)));
}

function readJson<T>(file: string, schema: z.ZodType<T>, what: string): T {
  if (!existsSync(file)) throw new UsageError(`Missing ${what}: ${file}. Set BLOCK_EDITOR_PROJECT to your project folder.`);
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(file, 'utf8')); } catch (e) {
    throw new UsageError(`${what} is not valid JSON (${file}): ${(e as Error).message}`);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new UsageError(`${what} has the wrong shape (${file}) at "${first?.path.join('.')}": ${first?.message}`);
  }
  return parsed.data;
}

export function loadBlocks(dir = projectDir()): Map<string, Block> {
  const registry = readJson(join(dir, 'registry.json'), RegistrySchema, 'block registry');
  const blocks = new Map(registry.blocks.map((b) => [b.type, b]));
  const problems = registryProblems(registry.blocks, blocks);
  if (problems.length > 0) throw new UsageError(`The block registry contradicts itself: ${problems.join(' ')}`);
  return blocks;
}

/** A wrong registry would send every agent the wrong way, so it is refused as a whole. */
function registryProblems(list: Block[], blocks: Map<string, Block>): string[] {
  const out: string[] = [];
  if (blocks.size !== list.length) out.push('Two blocks have the same type.');
  for (const block of list) {
    for (const child of block.accepts === '*' ? [] : block.accepts) {
      if (!blocks.has(child)) out.push(`"${block.type}" accepts "${child}", which does not exist.`);
    }
    for (const field of block.fields) {
      if (field.type === 'select' && !field.options?.length) out.push(`"${block.type}.${field.key}" is a select without options.`);
      const problem = field.default === undefined ? null : checkValue(field, field.default);
      if (problem) out.push(`The default of ${block.type}.${field.key} is wrong: ${problem}`);
    }
  }
  return out;
}

export function loadConfig(dir = projectDir()): Config {
  return readJson(join(dir, 'editor.config.json'), ConfigSchema, 'config');
}

export function templateIds(dir = projectDir()): string[] {
  const folder = join(dir, 'templates');
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
}

export function loadTemplate(id: string, dir = projectDir()): Template {
  const ids = templateIds(dir);
  // Only ids from the folder listing are ever turned into a path.
  if (!ID.test(id) || !ids.includes(id)) throw new UsageError(`No template "${id}". ${suggest(id, ids)}`);
  return { id, ...readJson(join(dir, 'templates', `${id}.json`), TemplateSchema, `template "${id}"`) };
}
