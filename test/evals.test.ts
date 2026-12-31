import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { grade } from '../evals/grade.ts';
import { writeProject } from '../evals/project.ts';
import { TASKS } from '../evals/tasks.ts';
import { loadBlocks } from '../src/project.ts';

// Before trusting a score, check the grader: a good solution must pass, an untouched project must fail.
const image = (id: string, src: string) => ({ id, type: 'image', props: { src, alt: 'A photo' } });
const SOLUTIONS: Record<string, unknown> = {
  launch: { name: 'Launch', pages: { home: { id: 'root', type: 'section', children: [
    { id: 'top', type: 'section', props: { width: 'narrow', background: 'muted' }, children: [
      { id: 'h', type: 'heading', props: { text: 'Winter light', level: 'h1' } }, { id: 't', type: 'text', props: { text: 'A book.' } },
      { id: 'b', type: 'button', props: { text: 'Read a sample', link: '/sample', variant: 'secondary' } }] },
    { id: 'c', type: 'countdown', props: { until: '2027-02-01', label: 'Until the premiere', frame: 'boxed' } },
    { id: 'f', type: 'faq-list', children: [1, 2, 3].map((i) => ({ id: `q${i}`, type: 'faq', props: { question: 'Q?', answer: 'A.' } })) },
    { id: 'n', type: 'newsletter', props: { title: 'News', submitText: 'Join', consentText: 'I agree.' } }] } } },
  workshop: { name: 'Workshop', pages: { home: { id: 'root', type: 'section', children: [
    { id: 'h', type: 'heading', props: { text: 'Learn to see light', level: 'h1' } },
    { id: 'g', type: 'gallery', children: [1, 2, 3].map((i) => image(`i${i}`, `/img/${i}.jpg`)) },
    { id: 'b', type: 'button', props: { text: 'Book a place', link: '/book' } }, { id: 'd', type: 'heading', props: { text: 'Dates' } }] } } },
  zine: { name: 'Zine', pages: { home: { id: 'root', type: 'section', children: [
    { id: 'h', type: 'heading', props: { text: 'Small zines about night trams', level: 'h1' } },
    { id: 'g', type: 'grid', children: [1, 2, 3].map((i) => ({ id: `p${i}`, type: 'product-card', props: { product: `issue-${i}` } })) },
    { id: 'c', type: 'gallery', props: { autoplay: true }, children: ['a', 'b', 'c', 'd'].map((x) => image(`i${x}`, `/img/${x}.jpg`)) },
    { id: 'b', type: 'button', props: { text: 'Buy the whole set', link: '/set' } }] } } },  autumn: { name: 'Autumn', pages: { home: { id: 'root', type: 'section', props: { paddingTop: 160 }, children: [
    { id: 'h', type: 'heading', props: { text: 'Autumn in the darkroom: 14 new prints', level: 'h1' } },
    { id: 'b', type: 'button', props: { text: 'Reserve your place', link: '/reserve' } },
    ...[[1, 7], [8, 14]].map(([from, to]) => ({ id: `g${from}`, type: 'grid', props: { columns: 4 }, children: Array.from({ length: to! - from! + 1 }, (_, i) => ({ id: `p${from! + i}`, type: 'product-card', props: { product: `print-${from! + i}` } })) })),
    { id: 'f', type: 'faq-list', children: [['Do you ship abroad?', 'Yes, to the whole EU.'], ['Are the prints signed?', 'Yes, on the back.']].map(([question, answer], i) => ({ id: `q${i}`, type: 'faq', props: { question, answer } })) },
    { id: 'n', type: 'newsletter', props: { title: 'News', submitText: 'Yes, write to me', consentText: 'I agree.' } }] } } },
};

for (const task of TASKS) {
  test(`grader for ${task.id}: passes a good solution, fails untouched files and changed rules`, () => {
    const root = mkdtempSync(join(tmpdir(), 'block-eval-'));
    const [dir, clean] = [join(root, 'project'), join(root, 'clean')];
    try {
      writeProject(dir); writeProject(clean);
      assert.ok(loadBlocks(dir).size > 50);
      assert.equal(grade(task, dir, clean).passed, false);
      writeFileSync(join(dir, 'templates', `${task.template}.json`), JSON.stringify(SOLUTIONS[task.template]));
      assert.deepEqual(grade(task, dir, clean), { passed: true, problems: [] });
      writeFileSync(join(dir, 'registry.json'), '{"blocks":[]}');
      assert.deepEqual(grade(task, dir, clean).problems, ['changed registry.json']);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
}
