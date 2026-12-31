# Does the MCP server help an agent?

Short answer: with this project and this model it does not make results better, because plain file access already gets everything right. It makes them cheaper. The first round also found a mistake in the server itself.

## How it works

1. **Tasks.** Four briefs in `tasks.ts`: build a page, repair a broken one, ask for a block that does not exist, and a brief that breaks the editor's limits.
2. **Two variants.** Same prompt, same model, same Read/Write/Edit/Glob/Grep tools. One of them also gets the MCP server.
3. **Grading.** Code decides, not the agent's own "done". The template has to be valid, contain what the brief asked for, and leave the registry, the config and the stores untouched.
4. **Checking the grader.** `test/evals.test.ts` proves that a good solution passes, and that untouched files or changed rules fail.
5. **Repeats.** One run proves nothing, so every task runs 5 to 10 times.

The project has 54 blocks and a 52 KB registry. Model: Claude Haiku 5.5, run on 2026-12-31. All 75 runs together cost $0.54.

## Results

| Task | Passed, files only | Passed, with MCP | Cost, files | Cost, MCP | Time, files | Time, MCP |
|---|---|---|---|---|---|---|
| 1 build a page | 5/5 | 5/5 | $0.0085 | $0.0070 | 17s | 14s |
| 2 repair a page | 5/5 | 5/5 | $0.0082 | $0.0035 | 15s | 11s |
| 3 ask for a missing block | 5/5 | 5/5 | $0.0077 | $0.0029 | 12s | 10s |
| 4 brief breaks limits | 10/10 | 10/10 | $0.0104 | $0.0084 | 26s | 25s |
| **all, mean per run** | 25/25 | 25/25 | $0.0090 | $0.0061 | 19s | 17s |

The MCP variant cost 32% less per run. Without it an agent reads the whole registry; with it, a few block descriptions. The gap is widest when the change is small (tasks 2 and 3) and almost gone when the brief touches many blocks.

Files results for tasks 1 to 3 come from round 1, MCP results for the same tasks from round 2, after the fix below. Task 4 is round 3 for both.

## What went wrong on the way

**Round 1: the server told agents to do too much.** In 6 of 15 runs an agent called `apply_template` although nobody asked for it. Five were dry runs. One really changed a store, and the brief had said not to. The agent explained it: "The workflow says to apply the template to a test store". That was my sentence in the server instructions. After changing it, the count was 0 of 20 in round 2 and 0 of 10 in round 3.

**Round 2: one task was wrong, not the agents.** The brief had one question for a block that needs two. Agents refused to invent the client's second question and said so. The grader failed them for it. I fixed the brief and ran task 4 again for both variants. The old results are still in `results/round-2.jsonl`.

## What this does not show

- Ten or fewer runs per cell. Small differences are noise.
- One small, cheap model. A larger one may behave differently.
- The grader uses the same rules as `validate_template`. That is fair for "will the editor accept it", and says nothing about how good the page looks.
- Costs are what Claude Code reports, including prompt caching.

## Run it

It uses your own Claude account. A run cost about one cent.

```bash
node evals/run.ts --runs 5 --round my-round
node evals/summary.ts my-round
```
