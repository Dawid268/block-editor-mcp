// Where stores live. JSON files by default, or your own system through a small module.
import { closeSync, existsSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { UsageError } from './errors.ts';
import type { Config, TemplateNode } from './project.ts';

export interface StoreDocument {
  version: number;
  template: string | null;
  pages: Record<string, TemplateNode>;
}

export interface StoreTarget {
  /** `null` when the store does not exist. */
  read(slug: string): Promise<StoreDocument | null>;
  /** Must fail when the stored version is not `expectedVersion` any more. */
  write(slug: string, document: StoreDocument, expectedVersion: number): Promise<void>;
}

export function conflict(slug: string): UsageError {
  return new UsageError(`"${slug}" was changed by someone else in the meantime. Nothing was written. Check the store and try again.`);
}

export function fileTarget(dir: string): StoreTarget {
  const path = (slug: string) => join(dir, 'stores', `${slug}.json`);
  const read = (slug: string): StoreDocument | null => {
    if (!existsSync(path(slug))) return null;
    try {
      const raw = JSON.parse(readFileSync(path(slug), 'utf8')) as Partial<StoreDocument>;
      return { version: raw.version ?? 0, template: raw.template ?? null, pages: raw.pages ?? {} };
    } catch (e) {
      throw new UsageError(`Store "${slug}" is not valid JSON: ${(e as Error).message}`);
    }
  };
  return {
    read: async (slug) => read(slug),
    async write(slug, document, expectedVersion) {
      const lock = `${path(slug)}.lock`;
      // "wx" fails if the file exists, so only one process gets past this line.
      let handle: number;
      try { handle = openSync(lock, 'wx'); } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
        throw new UsageError(`"${slug}" is being written by another process. Try again. If nothing is running, delete ${lock}.`);
      }
      const temp = `${path(slug)}.tmp`;
      try {
        if (read(slug)?.version !== expectedVersion) throw conflict(slug);
        // Write next to the file and rename: a crash never leaves half a store behind.
        writeFileSync(temp, `${JSON.stringify(document, null, 2)}\n`);
        renameSync(temp, path(slug));
      } finally {
        rmSync(temp, { force: true });
        closeSync(handle);
        rmSync(lock, { force: true });
      }
    },
  };
}

/** Loads `target` from the config. The module runs as your code, so it has to sit inside the project folder. */
export async function loadTarget(dir: string, config: Config): Promise<StoreTarget> {
  if (!config.target) return fileTarget(dir);
  const file = resolve(dir, config.target);
  if (relative(dir, file).startsWith('..')) throw new UsageError('"target" in the config must be a file inside the project folder.');
  if (!existsSync(file)) throw new UsageError(`Missing target module: ${file}`);
  const module = await import(pathToFileURL(file).href) as { default?: () => StoreTarget };
  if (typeof module.default !== 'function') throw new UsageError(`${file} must export a default function that returns { read, write }.`);
  return module.default();
}
