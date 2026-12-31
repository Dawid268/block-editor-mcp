import type { Template, TemplateNode } from './project.ts';

const MAX_TEXT = 40;

function short(value: unknown): unknown {
  if (typeof value === 'string' && value.length > MAX_TEXT) return `${value.slice(0, MAX_TEXT)}…(${value.length})`;
  return value;
}

/** Walks the tree depth first. `path` is what validate_template reports, so an agent can match the two. */
export function* walk(node: TemplateNode, path: string, depth = 0, parent?: TemplateNode): Generator<{ node: TemplateNode; path: string; depth: number; parent?: TemplateNode }> {
  const here = `${path} > ${node.type}#${node.id}`;
  yield { node, path: here, depth, parent };
  for (const child of node.children ?? []) yield* walk(child, here, depth + 1, node);
}

/** One indented line per block, long texts cut. A whole page fits in a fraction of its JSON. */
export function outlineTemplate(template: Template, search?: string) {
  const pages = Object.entries(template.pages);
  if (search) {
    const q = search.toLowerCase();
    const hits = pages.flatMap(([page, root]) => [...walk(root, page)]
      .filter(({ node }) => node.type === q || Object.values(node.props ?? {}).some((v) => typeof v === 'string' && v.toLowerCase().includes(q)))
      .map(({ path }) => path));
    return { template: template.id, search, hits };
  }
  const outline = pages.flatMap(([page, root]) => [`${page}:`, ...[...walk(root, page)].map(({ node, depth }) => {
    const props = Object.fromEntries(Object.entries(node.props ?? {}).map(([k, v]) => [k, short(v)]));
    return `${'  '.repeat(depth + 1)}${node.type}#${node.id}${Object.keys(props).length ? ` ${JSON.stringify(props)}` : ''}`;
  })]);
  return { template: template.id, name: template.name, outline };
}
