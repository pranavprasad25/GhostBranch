# Contributing to GhostBranch

For a suspected vulnerability, follow the [private reporting instructions](SECURITY.md).

Read the [roadmap](ROADMAP.md) to see which behavior belongs to each phase. For bug reports include the operating system, Node and Git versions, command, expected result and a minimal synthetic reproduction. Keep private URLs, customer inputs and real reports out of public issues.

## Local checks

Use Git, Node.js 24 and npm. Run `npm ci --ignore-scripts`, `npm run browser` and `npm test`. Linux hosts may require `npx playwright install --with-deps chromium`. The suite compiles the CLI and exercises real Git repositories and Chromium. It does not need a remote account or an AI key.

- `src/flow.ts` validates the JSON format. Update [the reference](docs/flows.md) when the schema changes.
- `src/git.ts`, `src/server.ts` and `src/environments.ts` manage checkouts, builds and local hosting.
- `src/recorder.ts`, `src/playback.ts` and `src/evidence.ts` handle browser interaction and events.
- `src/runner.ts` advances the paired sessions. `src/diff.ts` measures images. `src/results.ts` classifies observations independently of the CLI exit policy.
- `src/report.ts` packages `report/` into a self-contained HTML file. Keep user-provided names, paths and page text out of executable markup.
- `src/search.ts` chooses Git pivots and audits transitions. `src/investigate.ts` runs the probes. `src/hunt.ts` produces the investigation report. `src/export.ts` builds the standalone test.
- `src/inspect.ts`, `src/privacy.ts`, `src/bench.ts` and `src/imports.ts` handle optional evidence and data boundaries.
- `src/mirror.ts`, `src/compose.ts` and `src/ollama.ts` integrate live mirroring, backend stacks and local hypotheses.
- `src/demo.ts` creates the disposable checkout history using `examples/`.

For visual changes, run `npm run demo` and open the printed HTML path. Check both narrow and wide layouts, navigation with arrow keys, the wipe control, and steps where only one side has a screenshot. The included checkout should first differ at step 2 and first fail at step 5.

Run `npm run check:package` to pack a distribution under `.ghostbranch/release/` and verify a clean installation. On Linux, the engine checks in CI use `GHOSTBRANCH_TEST_ENGINES=firefox,webkit node --test test/deep.test.mjs` with both browser binaries installed. The Compose test runs on trusted main pushes. See the [investigation guide](docs/investigations.md).

## Website

Edit the templates and browser code in `web/`. Run `npm run site:build` to assemble the site in `.ghostbranch/site/`. For a local preview, run `npm run site:preview` and open the printed address. After edits, run `npm run site:build` in a second terminal and refresh the page. The build extracts reference chapters from README, the two Markdown guides and the security policy. When you rename a heading, update `scripts/site/docs.mjs`. The homepage and playground use `web/assets/dusk.webp`. The checkout demo uses the landscape drawn by `scripts/site/landscape.mjs`. The self-hosted fonts have licenses in `web/assets/fonts/`.

Run `npm run site:test` after installing Chromium. If the checkout example changes, run `npm run site:capture` to refresh the public demo using a fresh synthetic Git history. Review the resulting screenshots, metadata, flow and exported test before committing. Keep user reports and session files out of `web/`.

The Pages workflow checks pull requests and publishes the tested site from `main`. Only the deployment job receives permission to publish.

## Trust boundaries

Only compare trusted local apps and code. Worktrees share repository metadata. Build commands run on the host with the user's permissions. Do not point a privileged job at untrusted code. The included workflow tests GhostBranch against synthetic fixtures and uses a read-only GitHub token.

Treat reports and flows as sensitive. Masking hides screenshot regions only. Console output, paths, site identifiers and text checks can still contain data. Use test accounts, inspect artifacts before sending them anywhere and avoid publishing recordings by default.
