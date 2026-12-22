# GhostBranch

**Replay a browser journey on two Git revisions and find the first step where they disagree.**

A button changes color on Monday. On Tuesday the same button stops applying a discount. Both edits change the screenshot. Only one breaks checkout. GhostBranch gives you a way to inspect both, step by step.

## What we're building

Phase 1 is a local tool for web developers. Record a small journey in Chromium or write it as JSON. Run it against two commits or two local servers. Compare screenshots, named checks, browser failures and HTTP outcomes in an offline report. A visual difference is evidence to review. A broken check is a separate result.

We're building the TypeScript CLI and Playwright runner first, followed by the report, a checkout demo, recording and cross-platform tests. The CLI is under construction.

Phase 2 will use a selected failing check to search history with Git bisect, then add richer diagnostics and integrations. See the [two-phase roadmap and to-do list](ROADMAP.md) for deliverables and acceptance criteria.

## Design principles

- Keep runs local. No account, hosted backend or model required.
- Put the same interaction through both versions. Preserve failures on each side.
- Make intentional visual changes easy to distinguish from functional breakage.
- Leave the developer's working tree alone. Use disposable checkouts for trusted revisions.

MIT licensed. Contributions and reproducible bug reports are welcome.
