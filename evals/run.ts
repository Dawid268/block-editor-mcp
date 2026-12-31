// Runs Claude Code on every task, with and without the MCP server. Uses your own Claude account.
// node evals/run.ts [--model haiku] [--runs 3] [--task 1] [--variant files|mcp] [--round name]
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { grade } from './grade.ts';
import { writeProject } from './project.ts';
import { TASKS, type Task } from './tasks.ts';

const { values: opt } = parseArgs({ options: { model: { type: 'string', default: 'haiku' }, runs: { type: 'string', default: '3' }, task: { type: 'string' }, variant: { type: 'string' }, round: { type: 'string', default: 'results' } } });
const OUT = fileURLToPath(new URL('./results', import.meta.url));
const SERVER = fileURLToPath(new URL('../src/server.ts', import.meta.url));
const VARIANTS = ['files', 'mcp'] as const;
type Variant = (typeof VARIANTS)[number];

function claude(task: Task, variant: Variant, dir: string): Promise<string> {
  const mcp = { mcpServers: variant === 'mcp' ? { 'block-editor': { command: process.execPath, args: [SERVER], env: { BLOCK_EDITOR_PROJECT: dir } } } : {} };
  const config = join(dir, '..', 'mcp.json');
  writeFileSync(config, JSON.stringify(mcp));
  const args = ['-p', task.prompt, '--model', opt.model, '--max-budget-usd', '0.5', '--permission-mode', 'acceptEdits',
    // Same built-in tools for both. No shell, no personal settings, skills or other servers.
    '--tools', 'Read,Write,Edit,Glob,Grep', '--strict-mcp-config', '--mcp-config', config, '--setting-sources', 'project',
    '--disable-slash-commands', '--no-session-persistence', '--output-format', 'stream-json', '--verbose',
    ...(variant === 'mcp' ? ['--allowedTools', 'mcp__block-editor'] : [])];
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CLAUDE') && !k.toLowerCase().startsWith('npm_config')));
  return new Promise((done) => {
    const child = spawn('claude', args, { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 600_000 });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('error', (e) => done(`${out}\n${e.message}`));
    child.on('close', () => done(out));
  });
}

function lines(log: string): any[] {
  return log.split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
}

mkdirSync(join(OUT, 'logs'), { recursive: true });
for (let run = 1; run <= Number(opt.runs); run += 1) {
  for (const task of TASKS.filter((t) => !opt.task || opt.task.includes(t.id[0]!))) {
    for (const variant of VARIANTS.filter((v) => !opt.variant || v === opt.variant)) {
      const root = mkdtempSync(join(tmpdir(), 'block-eval-'));
      try {
        writeProject(join(root, 'project'));
        writeProject(join(root, 'clean'));
        const log = await claude(task, variant, join(root, 'project'));
        const events = lines(log);
        const end = events.findLast((e) => e.type === 'result');
        const calls: string[] = events.filter((e) => e.type === 'assistant').flatMap((e) => e.message.content).filter((c) => c.type === 'tool_use').map((c) => c.name.replace('mcp__block-editor__', ''));
        const stamp = `${new Date().toISOString().replace(/[:.]/g, '-')}__${task.id}__${variant}`;
        writeFileSync(join(OUT, 'logs', `${stamp}.jsonl`), log);
        const row = {
          task: task.id, variant, model: opt.model, run,
          // No result means the run itself broke. It is reported, not counted as a wrong answer.
          status: end && !end.is_error ? 'finished' : `broken: ${end?.subtype ?? log.slice(-200)}`,
          ...grade(task, join(root, 'project'), join(root, 'clean')),
          costUsd: end?.total_cost_usd ?? 0, turns: end?.num_turns ?? 0, seconds: Math.round((end?.duration_ms ?? 0) / 1000), calls,
        };
        appendFileSync(join(OUT, `${opt.round}.jsonl`), `${JSON.stringify(row)}\n`);
        console.log(`${row.passed ? 'PASS' : 'FAIL'} ${task.id} ${variant} #${run} $${row.costUsd.toFixed(3)} ${row.turns} turns ${row.seconds}s ${row.status === 'finished' ? '' : row.status} ${row.problems.slice(0, 3).join(' | ')}`);
      } finally { rmSync(root, { recursive: true, force: true }); }
    }
  }
}
