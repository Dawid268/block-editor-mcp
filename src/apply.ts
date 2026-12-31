import { RefusalError, UsageError } from './errors.ts';
import { loadBlocks, loadConfig, loadTemplate, projectDir, type Config } from './project.ts';
import { loadTarget } from './target.ts';
import { validateTemplate, type Violation } from './validate.ts';

function matches(pattern: string, slug: string): boolean {
  const source = pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp(`^${source}$`).test(slug);
}

/** Denied patterns are checked first, so "demo-live" stays closed even though "demo-*" is allowed. */
export function assertStoreAllowed(slug: string, config: Config): void {
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(slug)) throw new RefusalError('Refused: the store slug has a wrong format.');
  if (config.deniedStores.some((p) => matches(p, slug))) throw new RefusalError(`Refused: "${slug}" is on the denied list.`);
  if (!config.allowedStores.some((p) => matches(p, slug))) {
    throw new RefusalError(`Refused: "${slug}" is not a test store. Allowed: ${config.allowedStores.join(', ')}.`);
  }
}

export type ApplyResult =
  | { ok: true; store: string; template: string; dryRun: boolean; version: number; pages: string[] }
  | { ok: false; store: string; template: string; reason: string; violations: Violation[] };

export async function applyTemplate(args: { template: string; store: string; dryRun?: boolean }, dir = projectDir()): Promise<ApplyResult> {
  const config = loadConfig(dir);
  // Before anything else, also before the target module is loaded.
  assertStoreAllowed(args.store, config);

  const template = loadTemplate(args.template, dir);
  const violations = validateTemplate(template, loadBlocks(dir), config);
  if (violations.length > 0) {
    return { ok: false, store: args.store, template: template.id, reason: 'The template is not valid. The store was not changed.', violations };
  }

  const target = await loadTarget(dir, config);
  const current = await target.read(args.store);
  if (!current) throw new UsageError(`No store "${args.store}". This tool never creates stores.`);
  const version = current.version + 1;
  if (!args.dryRun) await target.write(args.store, { version, template: template.id, pages: template.pages }, current.version);
  return { ok: true, store: args.store, template: template.id, dryRun: args.dryRun ?? false, version, pages: Object.keys(template.pages) };
}
