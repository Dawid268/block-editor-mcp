#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { TOOLS, execute } from './tools.ts';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

const server = new McpServer({ name: 'block-editor', version }, {
  // The last sentence comes from an eval: "then apply_template on a test store" made agents change stores nobody asked them to touch.
  instructions: 'Work in this order: list_blocks and describe_block (what is allowed), edit the template file, validate_template until it is clean. Then stop. Use apply_template, also with dryRun, only when the user asks to put the template in a store.',
});

// Strict, so a misspelled argument is an error instead of being dropped without a word.
for (const tool of TOOLS) {
  server.registerTool(tool.name, { description: tool.description, inputSchema: z.strictObject(tool.shape), annotations: tool.annotations }, async (args: unknown) => {
    const { text, isError } = await execute(tool, args);
    return { content: [{ type: 'text' as const, text }], ...(isError ? { isError } : {}) };
  });
}

await server.connect(new StdioServerTransport());
