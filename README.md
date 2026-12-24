# GhostBranch

**Replay one browser journey on two Git revisions. Find the first broken check and verify the commit that introduced it.**

**[Build and compare a full-stack app](https://pranavprasad25.github.io/GhostBranch/fullstack/index.html)** · Paste a public GitHub URL and select two commits. Full-stack Studio builds and starts each Node.js revision in a separate browser runtime. Compare rendered pages, requests and API responses, then download the results. No CLI or GitHub token required. Use trusted, single-port npm projects and synthetic data in desktop Chrome or Edge. [Read the setup guide](docs/fullstack.md).

[Open Studio](https://pranavprasad25.github.io/GhostBranch/studio.html) · [Website](https://pranavprasad25.github.io/GhostBranch/) · [Play the demo](https://pranavprasad25.github.io/GhostBranch/#demo) · [Compare images](https://pranavprasad25.github.io/GhostBranch/playground.html) · [Build a command](https://pranavprasad25.github.io/GhostBranch/playground.html#command) · [Search the docs](https://pranavprasad25.github.io/GhostBranch/docs.html)

[![Windows and Linux verification](https://github.com/pranavprasad25/GhostBranch/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/pranavprasad25/GhostBranch/actions/workflows/ci.yml)
[![Security checks](https://github.com/pranavprasad25/GhostBranch/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/pranavprasad25/GhostBranch/actions/workflows/security.yml)
[![License MIT](https://img.shields.io/badge/license-MIT-5545b8)](LICENSE)

A checkout button changes color. Later, the same button stops applying a 20% discount. Which change broke the customer's order?

GhostBranch opens both versions in isolated browser sessions, performs the same actions on each and captures a pair of screenshots after every step. Open the offline report to compare the page, inspect HTTP outcomes and browser errors, and see the exact text that failed a check.

**Use GhostBranch without installing anything.** [Browser Studio](https://pranavprasad25.github.io/GhostBranch/studio.html) runs the checkout example, local HTML files and small static pages from public GitHub repositories. Record a journey, compare DOM-based images, trace a failing text check across up to twelve versions and download your report. Use trusted test pages only. See the [browser guide](https://pranavprasad25.github.io/GhostBranch/docs.html#studio) for limits. The CLI below supports full builds and native browser screenshots.

[Quick start](#quick-start) · [Record a journey](#record-a-journey) · [Flow reference](docs/flows.md) · [Investigation guide](docs/investigations.md) · [Two-phase roadmap](ROADMAP.md) · [Contribute](CONTRIBUTING.md)

![Checkout comparison in GhostBranch. Step 2 changes the button color. Step 5 shows a baseline total of ₹800 and a candidate total of ₹1,000.](docs/checkout.png)

## Quick start

Use **Git, Node.js 24 and npm**. Run these commands in a terminal.

```sh
git clone https://github.com/pranavprasad25/GhostBranch.git
cd GhostBranch
npm ci --ignore-scripts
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

## Find the breaking commit

```sh
node dist/cli.js demo --step 5
```

This recreates the example, selects the total check, and tests the Git history. The investigation verifies the last passing parent and the first failing revision on fresh builds. Open `report.html` for the timeline and patch. The output also includes `hunt.json` and a standalone `regression.mjs` test.

![Verified checkout regression showing the expected total, observed total, parent revision, commit timeline and patch](docs/investigation.png)

The example above includes an optional local model hypothesis. To request one, add `--ollama` followed by the name of an installed local model. Git and browser evidence determine the verdict.

To investigate your own project, use a known passing commit, a failing commit and the one-based number of an `expectText` step.

```sh
node dist/cli.js hunt v1.0.0 HEAD --repo ../my-app --build --flow journey.local.json --step 5
```

The search uses Git bisection, then audits the entire first-parent range for reversions. It checks up to 100 revisions after the baseline by default. It reports an inconclusive result if the boundary cannot be verified. Only run builds on trusted commits.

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

Exit codes are `0` for an accepted run or verified hunt, `1` for a failed policy, `2` for a setup or input error, `3` for an inconclusive hunt and `130` for interruption. Use `node dist/cli.js --help` for CLI usage.

A failed check on both sides can indicate a stale expectation. GhostBranch records that separately from a candidate-only failure. A missing control blocks subsequent steps on that side. The other browser can continue.

## Scope and privacy

GhostBranch is a local TypeScript CLI using Playwright, Git worktrees and Pixelmatch. Chromium is the default engine. Run `npm run browsers` to install Firefox and WebKit too. Browser rendering can vary across machines. Dynamic pages need stable data and explicit checks.

| Task | Starting point |
| --- | --- |
| Mirror two local apps live | `node dist/cli.js mirror http://localhost:3000 http://localhost:3001` |
| Compare DOM, accessibility and selected JSON fields | [Inspection options and test controls](docs/investigations.md#repeatability-and-deeper-comparisons) |
| Measure action latency and JS heap | [Repeated benchmarks](docs/investigations.md#performance-measurements) |
| Supply sanitized sessions or HAR fixtures | [Reviewed imports](docs/investigations.md#reviewed-data-imports) |
| Run independent backend databases | [Docker Compose example](docs/investigations.md#separate-test-backends-with-docker-compose) |
| Review a pull request | [GitHub Action and report retention](docs/investigations.md#pull-request-reviews-and-retention) |

Use trusted code and disposable test data. Builds run with your permissions. Browser contexts isolate cookies and storage, while requests to a shared backend can still change real data. The browser runner blocks off-origin HTTP traffic, service workers and WebSockets. Apps that depend on external resources may need local fixtures. Reports can contain private screenshots, pathnames, typed values and error messages. Inspect them before sharing.

Use `--redact` to produce a summary without screenshots or user text. Review the [security and privacy guide](SECURITY.md) before running builds or sharing artifacts. [Report a vulnerability privately](https://github.com/pranavprasad25/GhostBranch/security/advisories/new).

See the [two-phase checklist and acceptance tests](ROADMAP.md) for implementation details.

## Install a packaged build

The [v0.2.0 archive](https://github.com/pranavprasad25/GhostBranch/releases/tag/v0.2.0) predates the security updates on `main`. For the updated build, follow the quick start above and run `npm run check:package` in the checkout. It writes `ghostbranch-0.2.1.tgz` and its `.sha256` file under `.ghostbranch/release/`. Copy the verified archive to a new folder and run the following commands there.

```sh
npm install --ignore-scripts ./ghostbranch-0.2.1.tgz
npx playwright install chromium
npx ghostbranch demo
npx ghostbranch demo --step 5
```

The package contains the compiled CLI, examples and report templates. Use `npx ghostbranch` in place of `node dist/cli.js` for the other commands. Git and Node.js are still required.

## Development

Run `npm test` for TypeScript compilation, unit tests and browser integration tests. [GitHub Actions](https://github.com/pranavprasad25/GhostBranch/actions) runs the suite on Windows and Linux. See [CONTRIBUTING.md](CONTRIBUTING.md) for the module map and testing guidance.

The website lives in `web/`. Run `npm run site:test` to generate the static site under `.ghostbranch/site/` and test Studio, the replay, docs and playground in Chromium. For an opt-in network test with the two public example commits and WebContainers, install full Chromium with `npx playwright install chromium` and run `node scripts/site/live-fullstack.mjs` after the site tests. The CLI uses Git worktrees and Playwright.

[MIT License](LICENSE)
