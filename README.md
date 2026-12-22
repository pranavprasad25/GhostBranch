# GhostBranch

**Replay one browser journey on two Git revisions. See the first visual change and the first broken check.**

[![Windows and Linux verification](https://github.com/pranavprasad25/GhostBranch/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/pranavprasad25/GhostBranch/actions/workflows/ci.yml)
[![License MIT](https://img.shields.io/badge/license-MIT-5545b8)](LICENSE)

A checkout button changes color. Later, the same button stops applying a 20% discount. Which change broke the customer's order?

GhostBranch opens both versions in isolated Chromium sessions, performs the same actions on each and captures a pair of screenshots after every step. Open the offline report to compare the page, inspect HTTP outcomes and browser errors, and see the exact text that failed a check.

[Quick start](#quick-start) · [Record a journey](#record-a-journey) · [Flow reference](docs/flows.md) · [Two-phase roadmap](ROADMAP.md) · [Contribute](CONTRIBUTING.md)

![Checkout comparison in GhostBranch. Step 2 changes the button color. Step 5 shows a baseline total of ₹800 and a candidate total of ₹1,000.](docs/checkout.png)

## Quick start

Use **Git, Node.js 24 and npm**. Run these commands in a terminal.

```sh
git clone https://github.com/pranavprasad25/GhostBranch.git
cd GhostBranch
npm ci
npm run browser
npm run demo
```

On Linux machines missing browser libraries, use `npx playwright install --with-deps chromium` in place of `npm run browser`.

The demo creates a temporary Git repository with three commits and an [example store](examples/checkout/index.html). It compares the first and last commits using the [SAVE20 flow](examples/checkout.flow.json). No sign-in, cloud service or model is required.

**Open the `report.html` path printed in the terminal.** The default output is a fresh directory under `.ghostbranch/`. Use the first-difference and first-failure buttons to jump between two checkpoints.

| Step | What happened |
| --- | --- |
| 2 · Reveal coupon field | The Apply button changed from green to purple. |
| 4 · Apply coupon | Both pages receive the same discount response. The displayed totals diverge. |
| 5 · Verify total | The baseline shows ₹800. The candidate shows ₹1,000 and fails the check. |

Use the arrow keys to move through the journey. Switch between side-by-side screenshots, a draggable wipe and a highlighted pixel diff. Each run includes **`report.html`** with embedded images, **`result.json`** for scripts and **`frames/`** with individual PNGs.

The demo intentionally contains a regression and exits successfully by default. Run `node dist/cli.js demo --fail-on checks` to see exit code 1.

## Compare your own app

The demo builds the CLI. For a fresh install without the demo, run `npm run build` after installing dependencies. Run the following commands from the GhostBranch checkout.

### Try a clean comparison

Compare this repository's checkout example to itself. Every step should pass without differences.

```sh
node dist/cli.js compare HEAD HEAD --root examples/checkout --flow examples/checkout.flow.json --fail-on any
```

### Record a journey

Start your own local app, then record a journey in a new Chromium window.

```sh
node dist/cli.js record http://localhost:3000 --flow journey.local.json
```

1. Click, fill fields, choose options or scroll on the page.
2. **Alt+click a visible result** to capture the text that should remain correct.
3. Press **F8** or close the tab to save. Review the file and give the steps meaningful titles.

Use synthetic inputs. Ordinary field values are saved. The [flow reference](docs/flows.md) covers supported actions, locators, JSON API fixtures, masks and recorder limitations.

### Compare two running servers

Start each version on a separate loopback origin. The first `goto` step in the flow sets the initial path.

```sh
node dist/cli.js compare http://localhost:3000 http://localhost:3001 --flow journey.local.json
```

### Compare two commits

For a static site with a committed `public/index.html`, use a path relative to each revision's root.

```sh
node dist/cli.js compare main HEAD --repo ../my-app --root public --flow journey.local.json
```

For a trusted npm frontend, `--build` executes `npm ci` and `npm run build` inside each temporary worktree. It defaults to serving `dist/`. Use `--root` for a different build directory and `--spa` for client-side routing.

```sh
node dist/cli.js compare main HEAD --repo ../my-app --build --spa --flow journey.local.json
```

Both revision names must resolve locally. GhostBranch pins each to a commit ID before checkout. It leaves uncommitted edits out of the comparison and removes its worktrees after the run. To include uncommitted work, compare two running servers.

## Decide what should fail

| Option | Behavior |
| --- | --- |
| `--fail-on checks` | Default for `compare`. Fail on an action error or failed text check on either side. |
| `--fail-on any` | Also fail on differences in screenshots, outcomes, paths, HTTP events or browser errors. |
| `--fail-on none` | Report findings without failing on them. |
| `--tolerance 0.5` | Allow up to 0.5% changed pixels per frame. Default is 0. |
| `--out ./run-01` | Create a new output directory. Existing directories are never overwritten. |

Exit codes are `0` for an accepted run, `1` for a failed policy, `2` for a setup or input error and `130` for interruption. Use `node dist/cli.js --help` for CLI usage.

A failed check on both sides can indicate a stale expectation. GhostBranch records that separately from a candidate-only failure. A missing control blocks subsequent steps on that side. The other browser can continue.

## Scope and privacy

**Phase 1 is complete.** The current release is a local TypeScript CLI using Playwright, Git worktrees and Pixelmatch. It supports single-tab Chromium journeys, static sites and existing loopback servers. It records a journey first and then replays it. Chromium rendering can vary across machines. Dynamic pages need stable data and explicit checks.

Use trusted code and disposable test data. Builds run with your permissions. Browser contexts isolate cookies and storage, while requests to a shared backend can still change real data. The browser runner blocks off-origin HTTP traffic, service workers and WebSockets. Apps that depend on external resources may need local fixtures. Reports can contain private screenshots, pathnames, typed values and error messages. Inspect them before sharing.

**Phase 2 is planned.** It will focus on automated Git bisect with a chosen failure, verification of the suspected commit, generated regression tests, live mirroring, deeper performance analysis and optional local AI explanations. See the [full backlog and acceptance tests](ROADMAP.md).

## Development

Run `npm test` for TypeScript compilation, unit tests and browser integration tests. [GitHub Actions](https://github.com/pranavprasad25/GhostBranch/actions) runs the suite on Windows and Linux. See [CONTRIBUTING.md](CONTRIBUTING.md) for the module map and testing guidance.

[MIT License](LICENSE)
