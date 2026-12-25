# [![GhostBranch — Find the commit that broke it](docs/ghostbranch.png)](https://pranavprasad25.github.io/GhostBranch/)

**Website → [pranavprasad25.github.io/GhostBranch](https://pranavprasad25.github.io/GhostBranch/)** · [Live demo](https://pranavprasad25.github.io/GhostBranch/#demo) · [Documentation](https://pranavprasad25.github.io/GhostBranch/docs.html) · [CLI quick start](#quick-start)

GhostBranch replays the same clicks, form entries and checks on two versions of a web app. Inspect each step side by side, then trace a failed text check through Git history to find the commit that introduced it.

[![Windows and Linux verification](https://github.com/pranavprasad25/GhostBranch/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/pranavprasad25/GhostBranch/actions/workflows/ci.yml)
[![Security checks](https://github.com/pranavprasad25/GhostBranch/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/pranavprasad25/GhostBranch/actions/workflows/security.yml)
[![License MIT](https://img.shields.io/badge/license-MIT-5545b8)](LICENSE)

## Try it in your browser

**No installation required.** Public comparisons work without signing in.

| What you have | Where to start | What you can do |
| --- | --- | --- |
| A public Node.js repository | [Full-stack Studio](https://pranavprasad25.github.io/GhostBranch/fullstack/index.html) | Build two commits and compare the rendered pages, requests and API responses. |
| A private Node.js repository | [Private repositories](https://ghostbranch-studio-pranav.vercel.app/fullstack/index.html) | Choose a repository you can read and compare two commits. [Access and privacy](docs/fullstack.md#private-repositories) |
| Local HTML files or a public static site on GitHub | [Browser Studio](https://pranavprasad25.github.io/GhostBranch/studio.html) | Record a journey, mirror actions and trace a failed text check across up to 12 versions. |
| Two screenshots | [Image playground](https://pranavprasad25.github.io/GhostBranch/playground.html) | Highlight changed pixels, adjust the tolerance and download a diff. |

### Compare two commits from GitHub

1. Open [Full-stack Studio](https://pranavprasad25.github.io/GhostBranch/fullstack/index.html) in desktop Chrome or Edge. Paste a public repository URL and select **Find commits**.
2. Choose a baseline and a candidate. Under **Build settings**, set the app folder if needed and optionally add a read-only API path.
3. Review both revisions and their dependencies. Confirm you trust them, then select **Build and compare**. Inspect the results or download an offline report.

For a private project, [sign in with GitHub](https://ghostbranch-studio-pranav.vercel.app/fullstack/index.html). Choose **Grant repository access** and allow [GhostBranch Studio](https://github.com/apps/ghostbranch-studio) to read the repositories you select. Return to Studio, choose **Refresh** and pick your project. Only build code you can use in StackBlitz WebContainers.

**Try the record store** loads two example commits. See how adding ₹75 shipping changes the total from ₹800 to ₹875 in both the checkout and the API.

Full-stack Studio supports npm apps that serve the UI and backend on one port. Builds run in your browser and can access the network. Use test data only. See the [full-stack guide](https://pranavprasad25.github.io/GhostBranch/docs.html#fullstack) for limits or use the [CLI](#quick-start) for local servers, Docker Compose and native Playwright screenshots.

### Find a broken checkout

In the [coupon demo](https://pranavprasad25.github.io/GhostBranch/#demo), the first visible change is a button turning purple. A later commit breaks the discount. The same `SAVE20` coupon now leaves the customer paying **₹1,000 instead of ₹800**.

Open [Browser Studio](https://pranavprasad25.github.io/GhostBranch/studio.html), select **Run comparison**, then **Trace first failure**. GhostBranch repeats the check on each of three versions to verify which commit changed the price.

[![Replay the coupon demo. Step 2 changes the button color. Step 5 shows ₹800 on the baseline and ₹1,000 on the candidate.](docs/checkout.png)](https://pranavprasad25.github.io/GhostBranch/#demo)

## Quick start

To run the checkout demo locally, install **Git, Node.js 24 and npm**. Run these commands in a terminal.

```sh
git clone https://github.com/pranavprasad25/GhostBranch.git
cd GhostBranch
npm ci --ignore-scripts
npm run browser
npm run demo
```

On Linux machines missing browser libraries, use `npx playwright install --with-deps chromium` in place of `npm run browser`.

The CLI creates a temporary Git repository with three commits and an [example store](examples/checkout/index.html). It compares the first and last commits using the [SAVE20 flow](examples/checkout.flow.json).

**Open the `report.html` path printed in the terminal.** Use the first-difference and first-failure buttons to jump between the visual change and the broken check.

| Step | What happened |
| --- | --- |
| 2 · Reveal coupon field | The Apply button changed from green to purple. |
| 4 · Apply coupon | Both pages receive the same discount response. The displayed totals diverge. |
| 5 · Verify total | The baseline shows ₹800. The candidate shows ₹1,000 and fails the check. |

Use the arrow keys to move through the journey. Switch between side-by-side screenshots, a draggable wipe and a highlighted pixel diff. Each run creates a directory under `.ghostbranch/` with **`report.html`**, **`result.json`** and individual PNGs in **`frames/`**.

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

The demo builds the CLI. If you skipped it, run `npm run build` after installing dependencies. Run the following commands from the GhostBranch checkout or [build a command in the playground](https://pranavprasad25.github.io/GhostBranch/playground.html#command).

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

The browser studios reconstruct images from the DOM. Canvas content, animations and some styles can look different. The CLI captures native screenshots with Playwright and compares them with Pixelmatch. Chromium is the default engine. Run `npm run browsers` to install Firefox and WebKit too.

| Task | Starting point |
| --- | --- |
| Mirror two local apps live | `node dist/cli.js mirror http://localhost:3000 http://localhost:3001` |
| Compare DOM, accessibility and selected JSON fields | [Inspection options and test controls](docs/investigations.md#repeatability-and-deeper-comparisons) |
| Measure action latency and JS heap | [Repeated benchmarks](docs/investigations.md#performance-measurements) |
| Supply sanitized sessions or HAR fixtures | [Reviewed imports](docs/investigations.md#reviewed-data-imports) |
| Run independent backend databases | [Docker Compose example](docs/investigations.md#separate-test-backends-with-docker-compose) |
| Review a pull request | [GitHub Action and report retention](docs/investigations.md#pull-request-reviews-and-retention) |

Use trusted code and disposable test data. Local builds run with your permissions. Browser contexts isolate cookies and storage, but requests to a shared backend can still change real data. The CLI blocks off-origin HTTP traffic, service workers and WebSockets during replay. Apps that depend on external resources may need local fixtures.

Reports can contain screenshots, typed values, paths, API data and error messages. Review them before sharing. The CLI's `--redact` option produces a summary without screenshots or user text. See the [security and privacy guide](SECURITY.md) or [report a vulnerability privately](https://github.com/pranavprasad25/GhostBranch/security/advisories/new).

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

The website lives in `web/`. Run `npm run site:test` to generate the site under `.ghostbranch/site/` and test both studios, the replay, docs and playground in Chromium.

For an opt-in network test with the two public example commits and WebContainers, install full Chromium with `npx playwright install chromium` and run `node scripts/site/live-fullstack.mjs` after the site tests.

[Roadmap](ROADMAP.md) · [Flow reference](docs/flows.md) · [Investigation guide](docs/investigations.md) · [Contributing](CONTRIBUTING.md) · [MIT License](LICENSE)
