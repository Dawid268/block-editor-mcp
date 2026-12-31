// One definition per tool, shared by the MCP server and the CLI.
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { applyTemplate } from './apply.ts';
import { describeBlock, listBlocks } from './blocks.ts';
import { loadBlocks, loadConfig, loadTemplate, templateIds } from './project.ts';
import { outlineTemplate } from './template.ts';
import { validateTemplate } from './validate.ts';

export interface Tool {
  name: string;
  description: string;
  shape: z.ZodRawShape;
  annotations: ToolAnnotations;
  /** `ok: false` in the result means the action failed, so the client must see an error. */
  failureIsError?: boolean;
  run: (args: any) => unknown;
}

const READS: ToolAnnotations = { readOnlyHint: true, openWorldHint: false };
const CHANGES_STORE: ToolAnnotations = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false };

export const TOOLS: Tool[] = [
  {
    name: 'list_blocks',
    description: 'All editor blocks: type, label and what each one accepts as children. Start here.',
    shape: {},
    annotations: READS,
    run: () => listBlocks(loadBlocks()),
  },
  {
    name: 'describe_block',
    description: 'Fields of one block, short by default (key, type, default, options). Use `search` to filter fields, or `field` to get everything about one field, including limits and help.',
    shape: {
      type: z.string().describe('Block type, for example "button".'),
      field: z.string().optional().describe('Field key. Returns only this field, in full.'),
      search: z.string().optional().describe('Text in the field key, label or group.'),
    },
    annotations: READS,
    run: ({ type, field, search }) => describeBlock(loadBlocks(), type, { field, search }),
  },
  {
    name: 'list_templates',
    description: 'Ids of the templates in the project.',
    shape: {},
    annotations: READS,
    run: () => ({ templates: templateIds() }),
  },
  {
    name: 'outline_template',
    description: 'A template as an indented outline with long texts cut. Use `search` (block type or text) to get only the paths of matching blocks.',
    shape: {
      template: z.string().describe('Template id from list_templates.'),
      search: z.string().optional().describe('Exact block type, or part of a text.'),
    },
    annotations: READS,
    run: ({ template, search }) => outlineTemplate(loadTemplate(template), search),
  },
  {
    name: 'validate_template',
    description: 'Checks a template against the editor rules: known blocks and fields, allowed values, nesting, unique ids, leftover sample text. Each violation has a path and says what to change.',
    shape: { template: z.string().describe('Template id from list_templates.') },
    annotations: READS,
    run: ({ template }) => {
      const violations = validateTemplate(loadTemplate(template), loadBlocks(), loadConfig());
      return { ok: violations.length === 0, template, violations };
    },
  },
  {
    name: 'apply_template',
    description: 'CHANGES a store, so use it only when the user asks for that. Replaces all pages of a TEST store with the template. Validates first and changes nothing if the template is not valid. Refuses every store outside the allowed list, and stops if someone else changed the store in the meantime. Use `dryRun` to check without writing.',
    shape: {
      template: z.string().describe('Template id from list_templates.'),
      store: z.string().describe('Slug of a test store, for example "test-zine".'),
      dryRun: z.boolean().optional().describe('Run every check, write nothing.'),
    },
    annotations: CHANGES_STORE,
    failureIsError: true,
    run: (args) => applyTemplate(args),
  },
];

/** Compact text: one line per top-level key or list item. Indented JSON would spend tokens on whitespace. */
export function render(value: unknown): string {
  if (Array.isArray(value)) return value.map((v) => JSON.stringify(v)).join('\n');
  if (value && typeof value === 'object') {
    return Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => {
      if (!Array.isArray(v) || v.length === 0) return `${k}: ${JSON.stringify(v)}`;
      return `${k}:\n${v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n')}`;
    }).join('\n');
  }
  return JSON.stringify(value);
}

export interface Outcome {
  text: string;
  /** The tool threw: wrong input or a refusal. The CLI prints it on stderr. */
  threw: boolean;
  /** Becomes `isError` in MCP. */
  isError: boolean;
  /** Exit code of the CLI. Violations give 1 too, like a linter. */
  exitCode: 0 | 1;
}

export async function execute(tool: Tool, args: unknown): Promise<Outcome> {
  try {
    const result = await tool.run(args ?? {});
    const failed = (result as { ok?: boolean } | null)?.ok === false;
    return { text: render(result), threw: false, isError: failed && tool.failureIsError === true, exitCode: failed ? 1 : 0 };
  } catch (e) {
    return { text: `Error: ${e instanceof Error ? e.message : String(e)}`, threw: true, isError: true, exitCode: 1 };
  }
}
