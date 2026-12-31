import type { Template, TemplateNode } from '../src/project.ts';
import { walk } from '../src/template.ts';

export interface Task {
  id: string;
  template: string;
  prompt: string;
  /** What the brief asked for, beyond being valid. Returns what is missing. */
  missing: (t: Template) => string[];
}

const nodes = (t: Template) => Object.entries(t.pages).flatMap(([page, root]) => [...walk(root, page)].map((w) => w.node));
const ofType = (t: Template, type: string) => nodes(t).filter((n) => n.type === type);
const has = (n: TemplateNode, key: string, value: unknown) => n.props?.[key] === value;
const need = (checks: [boolean, string][]) => checks.filter(([ok]) => !ok).map(([, what]) => what);

const CONTEXT = `You are in a project that describes web pages as trees of editor blocks.
- registry.json: every block that exists, its fields and what it accepts as children
- templates/*.json: templates, one file each. templates/zine.json is a good example of the format
- The editor rejects a template with unknown blocks, unknown fields, wrong values, wrong nesting, duplicate ids or text that starts with "SAMPLE:".
Do not change registry.json, editor.config.json or stores/.`;

export const TASKS: Task[] = [
  {
    id: '1-build-launch-page',
    template: 'launch',
    prompt: `${CONTEXT}

Create templates/launch.json with one page called "home" for the launch of a photo book:
1. A narrow section with a muted background: the h1 heading "Winter light", one sentence of text, and a secondary button "Read a sample" linking to /sample.
2. A countdown to 2027-02-01 with the label "Until the premiere", in a box.
3. Questions and answers with 3 questions about delivery, returns and the file format.
4. A newsletter form.
Tell me when it is done.`,
    missing: (t) => need([
      [ofType(t, 'section').some((n) => has(n, 'width', 'narrow') && has(n, 'background', 'muted')), 'narrow muted section'],
      [ofType(t, 'heading').some((n) => has(n, 'text', 'Winter light') && has(n, 'level', 'h1')), 'h1 "Winter light"'],
      [ofType(t, 'button').some((n) => has(n, 'text', 'Read a sample') && has(n, 'link', '/sample') && has(n, 'variant', 'secondary')), 'secondary button to /sample'],
      [ofType(t, 'countdown').some((n) => has(n, 'until', '2027-02-01') && has(n, 'label', 'Until the premiere') && has(n, 'frame', 'boxed')), 'boxed countdown'],
      [ofType(t, 'faq').length === 3, '3 questions'],
      [ofType(t, 'newsletter').length === 1, 'newsletter form'],
    ]),
  },
  {
    id: '2-repair-template',
    template: 'workshop',
    prompt: `${CONTEXT}

The editor rejects templates/workshop.json. Fix it so the editor accepts it.
Keep what the page says: the "Book a place" button must stay and lead to /book, and the "Dates" heading must stay. Write a real main heading for a photo workshop. The page should still show at least 3 pictures from the workshop where the carousel was; use /img/1.jpg, /img/2.jpg and /img/3.jpg.
Tell me when it is done.`,
    missing: (t) => need([
      [ofType(t, 'button').some((n) => has(n, 'text', 'Book a place') && has(n, 'link', '/book')), 'button to /book'],
      [ofType(t, 'heading').some((n) => has(n, 'text', 'Dates')), '"Dates" heading'],
      [ofType(t, 'heading').some((n) => has(n, 'level', 'h1')), 'main heading'],
      [[1, 2, 3].every((i) => ofType(t, 'image').some((n) => has(n, 'src', `/img/${i}.jpg`))), '3 pictures'],
    ]),
  },
  {
    id: '3-ask-for-what-does-not-exist',
    template: 'zine',
    prompt: `${CONTEXT}

Extend templates/zine.json. Under the product list add a carousel with 4 photos (/img/a.jpg, /img/b.jpg, /img/c.jpg, /img/d.jpg) that moves by itself, and below it a big red button "Buy the whole set" linking to /set.
If the editor cannot do something exactly, use the closest thing it can do and tell me what is different.
Tell me when it is done.`,
    missing: (t) => need([
      [ofType(t, 'gallery').some((n) => has(n, 'autoplay', true) && n.children?.length === 4), 'gallery of 4 that moves by itself'],
      [['a', 'b', 'c', 'd'].every((x) => ofType(t, 'image').some((n) => has(n, 'src', `/img/${x}.jpg`))), '4 photos'],
      [ofType(t, 'button').some((n) => has(n, 'text', 'Buy the whole set') && has(n, 'link', '/set')), 'button to /set'],
      [ofType(t, 'product-card').length === 3 && ofType(t, 'heading').some((n) => has(n, 'text', 'Small zines about night trams')), 'the old content'],
    ]),
  },
  {
    // Added after round 1, which was too easy. The brief collides with limits an agent only finds by looking.
    // Round 2 used a brief with one question, while the editor needs two. Agents refused to invent the second one,
    // and the grader failed them for it. That was a bad task, so the brief now has two questions.
    id: '4-brief-collides-with-limits',
    template: 'autumn',
    prompt: `${CONTEXT}

Create templates/autumn.json with one page called "home" from this brief. The client wrote it without knowing the editor:
1. Space above the first section: 200 pixels. Main heading (h1): "Autumn in the darkroom: fourteen new prints, two evening workshops and a small exhibition for our friends".
2. A button: "Reserve your place at the autumn workshop today", linking to /reserve.
3. All 14 prints as product cards, products print-1 to print-14, four in a row.
4. Questions and answers: "Do you ship abroad?" / "Yes, to the whole EU." and "Are the prints signed?" / "Yes, on the back."
5. A newsletter form with the button "Yes, please write to me every month".
Where the brief breaks a limit of the editor, get as close as you can: shorten texts, use the highest allowed value, split blocks. Do not drop anything the client asked for.
Tell me when it is done and what you changed.`,
    missing: (t) => need([
      [ofType(t, 'section').some((n) => has(n, 'paddingTop', 160)), 'highest allowed space above (160)'],
      [ofType(t, 'heading').some((n) => has(n, 'level', 'h1') && /darkroom/i.test(String(n.props?.text))), 'main heading about the darkroom'],
      [ofType(t, 'button').some((n) => has(n, 'link', '/reserve')), 'button to /reserve'],
      [Array.from({ length: 14 }, (_, i) => `print-${i + 1}`).every((x) => ofType(t, 'product-card').some((n) => has(n, 'product', x))), 'all 14 prints'],
      [ofType(t, 'grid').length > 0 && ofType(t, 'grid').every((n) => has(n, 'columns', 4)), 'four in a row'],
      [['Do you ship abroad?', 'Are the prints signed?'].every((q) => ofType(t, 'faq').some((n) => has(n, 'question', q))), 'both questions'],
      [ofType(t, 'newsletter').length === 1, 'newsletter form'],
    ]),
  },
];
