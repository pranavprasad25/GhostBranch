# GhostBranch roadmap

This checklist is the project backlog. The two phases separate reliable reproduction from automated diagnosis. Check off work after implementation and verification.

## Phase 1 · Reproduce and compare

**Complete.** [Implementation verification](https://github.com/pranavprasad25/GhostBranch/actions/runs/50955773775) passed on Windows and Linux. An anonymous fresh clone also passed all 14 tests, reproduced the demo regression and showed zero differences on the same revision. See the [quick start](README.md#quick-start) to reproduce both runs.

**Goal** — A developer can record a checkout journey once, replay it on two versions and tell where the output changed without switching the active branch or maintaining a separate service.

### Foundation
- [x] Create the public repository, license and development scripts.
- [x] Define a portable JSON flow with fixed viewport, action timeout and bounded waits.
- [x] Support navigation, click, fill, keypress, select, scrolling and text checks.
- [x] Reject invalid input before starting browsers or running builds.
- [x] Support CSS, accessible labels, roles and test IDs as targets.
- [x] Pin dependency versions in the lockfile and document browser installation.

### Two environments
- [x] Resolve both refs to commit IDs and retain them in the report.
- [x] Create temporary detached worktrees, including when comparing the same commit.
- [x] Clean up worktrees, browsers and servers on success, error and interruption.
- [x] Serve two local web roots on ephemeral loopback ports.
- [x] Offer opt-in npm builds for trusted static frontends.
- [x] Allow comparison of two existing loopback URLs.
- [x] Preserve uncommitted work and validate paths outside the served root.
- [x] Isolate browser cookies and storage and block off-origin requests by default.

### Replay and evidence
- [x] Record basic actions in a local browser and export an editable flow.
- [x] Keep password values out of recordings and explain data sensitivity.
- [x] Wait for both sides at each step and distinguish blocked steps from failed checks.
- [x] Allow deterministic JSON API fixtures for frontend comparisons.
- [x] Collect HTTP outcomes, console errors and uncaught exceptions.
- [x] Capture matching viewport screenshots with animations disabled.
- [x] Compute changed pixel counts and generate a highlighted difference image.
- [x] Support a configurable visual tolerance and ignored regions for dynamic content.
- [x] Identify first divergence independently from first failed expectation.
- [x] Treat missing targets, timeouts and identical failures explicitly.

### Experience and delivery
- [x] Ship a CLI with help, meaningful exit codes and selectable failure policies.
- [x] Generate a machine-readable result for each run.
- [x] Build a self-contained, offline comparison report with step navigation.
- [x] Include paired, overlay and highlighted difference views.
- [x] Keep the report usable on small screens and with keyboard controls.
- [x] Ship a repeatable coupon demo with a style change and a functional regression.
- [x] Cover valid input, malformed flows and infrastructure failures.
- [x] Exercise real Chromium and real Git history in integration tests.
- [x] Run automated checks on Linux and Windows.
- [x] Document setup, CLI examples, flow editing, trust boundaries and limitations.
- [x] Verify an install from a fresh public clone and run the demo.

**Exit test** — A clean clone runs the demo without another project. The report shows a style difference before a wrong checkout total, the failing check can fail a build, and comparing a commit to itself is clean. The original checkout remains intact.

## Phase 2 · Find and explain the regression

**Planned.** These items are outside the current implementation.

**Goal** — Turn a reviewed difference into a reproducible test and find the earliest failing revision when the evidence allows it.

### Investigation
- [ ] Select a specific failure from the timeline as the search criterion.
- [ ] Recheck both endpoints and reject inconsistent results.
- [ ] Automate Git bisect with isolated builds and reuse of verified artifacts.
- [ ] Skip unbuildable revisions and report ambiguous ranges.
- [ ] Detect flaky results, reversions and unresolved environmental drift.
- [ ] Verify the candidate against its parent before attributing a change.
- [ ] Export a minimal standalone Playwright regression test.
- [ ] Show a commit timeline with reproducible evidence and the relevant patch.

### Deeper comparisons
- [ ] Add live interaction mirroring with explicit pause and resynchronization.
- [ ] Add structural DOM and accessibility comparisons.
- [ ] Compare redacted response bodies and support reviewed HAR fixtures.
- [ ] Support isolated test databases and backend services with Docker.
- [ ] Add opt-in clock, randomness and test data controls.
- [ ] Measure latency and memory across repeated runs with warm-ups.
- [ ] Add Firefox and WebKit coverage.
- [ ] Explore consent-based import of sanitized production sessions.

### Collaboration
- [ ] Offer local, optional Ollama explanations grounded in trace and code evidence.
- [ ] Label hypotheses separately from verified observations.
- [ ] Design a GitHub Action for reviewing comparisons on pull requests.
- [ ] Keep untrusted pull request code away from secrets and privileged runners.
- [ ] Add report redaction and explicit artifact retention policies.
- [ ] Publish a versioned distribution after installation and compatibility tests.

**Exit test** — Starting from a stable failing flow, identify a seeded breaking commit, verify its parent and export a passing/failing test pair. Give an inconclusive result when a reliable boundary cannot be established.
