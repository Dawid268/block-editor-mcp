# block-editor-mcp

An MCP server and CLI that let coding agents build pages from an editor's own blocks, and stop them from inventing blocks or touching a live store.

I pulled this out of an internal tool that my agents use to build shop templates in a visual editor. Before it existed, every agent wrote its own throwaway scripts: find out what a block can do, edit the template, check it, put it in a test store. This is a clean, standalone version with a small example project instead of the private API.

## Is it for you?

It helps when pages are built from a fixed set of blocks and you want agents to do some of that work:

- a page builder or CMS with its own blocks
- a design system, where agents should use your components and nothing else
- email, form or dashboard builders that store layouts as JSON

It does not help when agents edit ordinary HTML or components in code. A linter and a component catalog do that job better. It also does not write pages by itself: the agent edits the template file, these tools tell it what is allowed and check the result.

## Try it

Needs Node 22.18 or newer.

```bash
npm ci
npm run cli describe_block '{"type":"section","search":"color"}'
npm run cli validate_template '{"template":"workshop"}'
```

The `workshop` template is broken on purpose, so you see answers like this:

```
{"rule":"known-block","path":"home > section#w-top > carousel#w-slider","message":"\"carousel\" is not an editor block. Available: section, grid, heading, text, button, image, quote, product-card."}
{"rule":"known-field","path":"home > section#w-top > button#w-cta","message":"\"color\" is not a field of \"button\". Fields: text, link, variant."}
```

To use it in Claude Code:

```bash
npm run build
claude mcp add block-editor -- node "$PWD/dist/server.js"
```

It speaks plain MCP over stdio, so other MCP clients can run the same command.

## Use it with your own blocks

```bash
node dist/cli.js init my-project
export BLOCK_EDITOR_PROJECT="$PWD/my-project"
```

| File | What goes there |
|---|---|
| `registry.json` | your blocks, their fields and what they accept as children |
| `editor.config.json` | which stores may be changed, and the text that marks unfinished content |
| `templates/*.json` | pages as trees of blocks |
| `stores/*.json` | where templates are applied |

The first three point to a JSON Schema, so your editor completes and checks it as you type. A registry that contradicts itself is refused with a list of problems.

**Your stores are not JSON files?** Set `"target": "my-target.mjs"` in the config and export a function that returns `read` and `write`. [`example/http-target.mjs`](example/http-target.mjs) does it for an HTTP API in about 30 lines and is covered by the tests. The target runs as your code, so use only a file you trust.

When the server is registered in Claude Code, pass the folder with `-e BLOCK_EDITOR_PROJECT=/path/to/my-project`.

## Tools

| Tool | What it does | Changes anything? |
|---|---|---|
| `list_blocks` | every block and what it accepts as children | no |
| `describe_block` | fields of one block, short by default | no |
| `list_templates` | template ids | no |
| `outline_template` | a template as an indented outline, or paths of matching blocks | no |
| `validate_template` | unknown blocks and fields, bad values, nesting, duplicate ids, leftover sample text | no |
| `apply_template` | replaces the pages of a **test** store | **yes** |

## Decisions worth explaining

**Safety rules live in code, not in the prompt.** `apply_template` works only on stores that match the allowed patterns. The denied list is checked first, so `demo-live` stays closed even though `demo-*` is open. It also validates the template itself instead of trusting the agent to have done it.

**A failed action has to look like a failure.** The internal version once returned `ok: false` in the text while the MCP call itself was marked as successful, so an agent could read it as done. Now a failed `apply_template` sets `isError`. Violations from `validate_template` do not, because finding them is that tool's job.

**Short answers first, details on request.** `describe_block` leaves out labels, limits and help until the agent asks for one field. In the internal tool, with a much larger registry, this cut the answer for one block from 5331 to 4102 characters, and to 1128 with `search`. For the example project, run `npm run measure`:

| Answer | Raw JSON | Tool |
|---|---|---|
| `describe_block section` | 937 | 382 |
| `describe_block section`, search "color" | 937 | 128 |
| `outline_template zine` | 712 | 493 |

These are characters, not tokens.

**Two agents cannot overwrite each other.** Every write names the version it started from, and a lock file lets one process in at a time. The second agent gets an error that says the store has changed. I ran 12 processes at once against one store: 7 got through, 5 were told to try again, and the version went from 1 to 8.

**Errors say what to try next.** Ask for `buton` and you get `Similar: button`. A misspelled argument is an error too. By default it would be dropped without a word, and the agent would not know its filter did nothing.

**One definition for MCP and CLI.** Both read `src/tools.ts`, so a tool can be tested from a terminal. The CLI exits with 1 when a template has violations, like a linter.

## Does it help?

I ran Claude Haiku 5.5 on four briefs, with the server and with plain file access. Both got 25 of 25 right in the final setup, so on this small project the server does **not** improve the results. It made a run 32% cheaper on average, because agents stop reading the whole registry.

The evals also caught a mistake of mine: one sentence in the server instructions made agents change a store nobody asked them to touch. Method, numbers and what they do not show: [evals/README.md](evals/README.md).

## Limits

- Field types are text, number, boolean and select. There are no lists or nested objects as field values.
- `apply_template` replaces whole pages. It does not merge changes made by hand.

## Tests

`npm test` runs 26 tests, including the graders of the evals, a real MCP client over stdio, the HTTP target against a local server, version conflicts, and checks that a refusal, a dry run and an invalid template leave the store untouched.

## License

MIT
