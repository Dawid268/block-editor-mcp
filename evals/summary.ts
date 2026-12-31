// node evals/summary.ts <round>
import { readFileSync } from 'node:fs';

const rows = readFileSync(new URL(`./results/${process.argv[2] ?? 'results'}.jsonl`, import.meta.url), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const finished = rows.filter((r) => r.status === 'finished');
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const line = (name: string, rs: any[]) => console.log(`${name.padEnd(42)} ${`${rs.filter((r) => r.passed).length}/${rs.length}`.padStart(6)}  $${mean(rs.map((r) => r.costUsd)).toFixed(3)}  ${mean(rs.map((r) => r.turns)).toFixed(1).padStart(5)} turns  ${Math.round(mean(rs.map((r) => r.seconds)))}s`);

for (const task of [...new Set(finished.map((r) => r.task))].sort()) for (const v of ['files', 'mcp']) line(`${task} ${v}`, finished.filter((r) => r.task === task && r.variant === v));
console.log('');
for (const v of ['files', 'mcp']) line(`all ${v}`, finished.filter((r) => r.variant === v));
if (finished.length < rows.length) console.log(`${rows.length - finished.length} broken runs left out`);
const applied = finished.filter((r) => r.calls.includes('apply_template'));
console.log(`\napply_template used without being asked: ${applied.length} of ${finished.filter((r) => r.variant === 'mcp').length} mcp runs`);
const why = new Map<string, number>();
for (const r of finished) for (const p of new Set((r.problems as string[]).map((x) => x.split(':')[0]))) why.set(`${r.variant} ${p}`, (why.get(`${r.variant} ${p}`) ?? 0) + 1);
if (why.size) console.log('\nfailed runs by reason:', Object.fromEntries(why));
