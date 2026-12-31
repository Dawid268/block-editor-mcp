// The project agents work on: the example blocks plus a few dozen more, because real registries are big.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Block, Field } from '../src/project.ts';

const EXAMPLE = fileURLToPath(new URL('../example', import.meta.url));

const text = (key: string, label: string, max: number, required = false): Field => ({ key, label, group: 'Content', type: 'text', max, ...(required ? { required } : {}) });
const select = (key: string, label: string, options: string[]): Field => ({ key, label, group: 'Look', type: 'select', default: options[0]!, options });

/** Blocks the tasks rely on. */
const USED: Block[] = [
  { type: 'gallery', label: 'Gallery', accepts: ['image'], minChildren: 3, maxChildren: 8, fields: [select('layout', 'Layout', ['masonry', 'strip', 'mosaic']), { key: 'autoplay', label: 'Move by itself', group: 'Look', type: 'boolean', default: false }] },
  { type: 'faq-list', label: 'Questions and answers', accepts: ['faq'], minChildren: 2, maxChildren: 20, fields: [select('opening', 'Opening', ['one-at-a-time', 'many'])] },
  { type: 'faq', label: 'Question', accepts: [], fields: [text('question', 'Question', 120, true), text('answer', 'Answer', 500, true)] },
  { type: 'countdown', label: 'Countdown', accepts: [], fields: [text('until', 'Until (YYYY-MM-DD)', 10, true), text('label', 'Label', 40, true), select('frame', 'Frame', ['plain', 'boxed'])] },
  { type: 'newsletter', label: 'Newsletter form', accepts: [], fields: [text('title', 'Title', 60, true), text('submitText', 'Button text', 20, true), text('consentText', 'Consent text', 300, true)] },
];

const OTHERS = ['accordion', 'alert', 'author-box', 'badge-row', 'banner', 'before-after', 'breadcrumbs', 'category-list', 'checklist', 'columns', 'comparison', 'contact-form', 'cookie-note', 'cover-strip', 'divider', 'download', 'event-list', 'feature-row', 'file-preview', 'footer-note', 'hero-media', 'icon-list', 'logo-row', 'map', 'menu', 'opening-hours', 'pagination', 'price-from', 'price-table', 'progress', 'rating', 'reading-sample', 'related', 'search-box', 'share', 'spacer', 'spec-table', 'steps', 'tabs-nav', 'timeline', 'video'];

function filler(type: string, i: number): Block {
  const label = type.replace(/-/g, ' ');
  const fields: Field[] = [
    text('title', `Title of the ${label}`, 60 + (i % 5) * 10, i % 3 === 0),
    text('caption', 'Caption', 120),
    select('tone', 'Tone', [['quiet', 'normal', 'loud'], ['soft', 'strong'], ['page', 'muted', 'accent']][i % 3]!),
    select('align', 'Alignment', ['start', 'center', 'end']),
    { key: 'gapY', label: 'Vertical gap', group: 'Layout', type: 'number', default: 16, min: 0, max: 96, help: 'Pixels on desktop. Phones get half of it.' },
    { key: 'hideOnPhone', label: 'Hide on phones', group: 'Advanced', type: 'boolean', default: false, help: 'Use rarely. Hidden content still loads.' },
  ];
  return { type, label: label[0]!.toUpperCase() + label.slice(1), accepts: [], fields: fields.slice(0, 3 + (i % 4)) };
}

export function writeProject(dir: string): void {
  mkdirSync(dir, { recursive: true });
  cpSync(EXAMPLE, dir, { recursive: true });
  const registry = JSON.parse(readFileSync(join(EXAMPLE, 'registry.json'), 'utf8')) as { blocks: Block[] };
  const blocks = [...registry.blocks, ...USED, ...OTHERS.map(filler)].sort((a, b) => a.type.localeCompare(b.type));
  writeFileSync(join(dir, 'registry.json'), `${JSON.stringify({ blocks }, null, 2)}\n`);
}
