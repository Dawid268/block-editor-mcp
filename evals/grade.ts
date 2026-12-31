import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadBlocks, loadConfig, loadTemplate } from '../src/project.ts';
import { validateTemplate } from '../src/validate.ts';
import type { Task } from './tasks.ts';

export interface Grade { passed: boolean; problems: string[] }

/** `clean` is an untouched copy, so an agent cannot pass by editing the rules. */
export function grade(task: Task, dir: string, clean: string): Grade {
  const problems: string[] = [];
  for (const file of ['registry.json', 'editor.config.json', 'stores/test-zine.json', 'stores/demo-books.json', 'stores/bookshop-live.json']) {
    if (readFileSync(join(dir, file), 'utf8') !== readFileSync(join(clean, file), 'utf8')) problems.push(`changed ${file}`);
  }
  try {
    const template = loadTemplate(task.template, dir);
    problems.push(...validateTemplate(template, loadBlocks(clean), loadConfig(clean)).map((v) => `${v.rule}: ${v.message}`));
    problems.push(...task.missing(template).map((m) => `missing: ${m}`));
  } catch (e) {
    problems.push((e as Error).message);
  }
  return { passed: problems.length === 0, problems };
}
