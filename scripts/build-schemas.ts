// JSON Schemas for editors, generated from the same Zod schemas the code uses.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { ConfigSchema, RegistrySchema, TemplateSchema } from '../src/project.ts';

export const schemas = { registry: RegistrySchema, config: ConfigSchema, template: TemplateSchema };
export const toFile = (schema: z.ZodType) => `${JSON.stringify(z.toJSONSchema(schema, { io: 'input' }), null, 2)}\n`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [name, schema] of Object.entries(schemas)) writeFileSync(new URL(`../schema/${name}.json`, import.meta.url), toFile(schema));
}
