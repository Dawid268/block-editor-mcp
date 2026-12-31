#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { TOOLS, execute } from './tools.ts';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

const server = new McpServer({ name: 'block-editor', version }, {
  instructions: 'Work in this order: list_blocks and describe_block (what is allowed), edit the template file, validate_template until it is clean, then apply_template on a test store. Only apply_template changes anything.',
});

// Strict, so a misspelled argument is an error instead of being dropped without a word.
for (const tool of TOOLS) {
  server.registerTool(tool.name, { description: tool.description, inputSchema: z.strictObject(tool.shape), annotations: tool.annotations }, async (args: unknown) => {
    const { text, isError } = await execute(tool, args);
    return { content: [{ type: 'text' as const, text }], ...(isError ? { isError } : {}) };
  });
}

await server.connect(new StdioServerTransport());
