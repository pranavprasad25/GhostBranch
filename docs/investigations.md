# Investigating a regression

Start with a [reviewed journey](flows.md) and two commits from the same first-parent history. The examples below use the CLI compiled with `npm run build`. For a local package installation, substitute `npx ghostbranch` for `node dist/cli.js`.

## From a failed step to a patch

```sh
node dist/cli.js demo
node dist/cli.js demo --step 5
```

The first command compares two versions. The second recreates that example and investigates the failed total check. Demo commit IDs vary because each invocation creates a new disposable repository.

For your own app, select a candidate-only failed `expectText` step in the HTML report. Its investigation hint includes the two commit IDs, engine and one-based step. Supply the original flow, repository and build options. The hint never executes code.

```sh
node dist/cli.js compare v1.0.0 HEAD --repo ../shop --build --flow shop.local.json
node dist/cli.js hunt v1.0.0 HEAD --repo ../shop --build --flow shop.local.json --step 5 --out findings
```

For a committed static site use `--root public` instead of `--build`. Both commits must be available locally. A hunt needs Git history, so existing servers and Compose targets are comparison-only.

1. Resolve both commits. Reject unrelated first-parent ranges and ranges over `--limit` (default 100 revisions after the good endpoint, maximum 10,000).
2. Run the flow through the selected check twice at each endpoint. Every attempt starts with a fresh browser context. A failed prerequisite action makes a revision untestable. Earlier text mismatches do not stop replay but only the selected text check decides the search.
3. Use `git rev-list --bisect` on the first-parent chain to pick intermediate revisions. The original branch stays checked out. Repeated attempts share the pinned revision's temporary build, and the audit reuses probe results within the hunt.
4. Audit the remaining first-parent commits for hidden reversions, changed failure signatures and skipped builds. **Total work is linear in the range.** Narrow the range before running expensive builds. A merged feature is attributed to its first-parent integration point.
5. Rebuild the candidate and its parent independently, then repeat their checks. GhostBranch reports a verified boundary only when the parent still passes and the child still fails with matching observations.

The consistency signature covers the selected text, browser errors, HTTP outcomes and any enabled JSON projections. A passing revision after a failure, a changed failure signature, an unreadable build, an unstable endpoint or conflicting evidence produces an **inconclusive** report. Retries reduce uncertainty but cannot prove determinism. Inspect the timeline before treating a commit as causal.

| File | Contents |
| --- | --- |
| `report.html` | Offline timeline with probe order, attempts, the first failing revision and its parent when verified, plus a highlighted patch. |
| `hunt.json` | Machine-readable status, reason, timeline and any ambiguous candidates. |
| `regression.mjs` | Standalone test with the journey through the selected check and its fixtures. Contains synthetic input values. |

Exit code 0 means verified, 3 means inconclusive, 2 means invalid input or an infrastructure error. In a project with `playwright` installed and the appropriate browser downloaded, start the parent on a local server, run the exported test, replace the server with the suspect revision and run it again.

```sh
node findings/regression.mjs http://localhost:3000
```

The test exits successfully when the selected check passes and fails when the total is wrong. It requires Playwright and a running site, and works without the GhostBranch package.

### Optional local explanation

```sh
node dist/cli.js demo --step 5 --ollama qwen2.5:3b
```

Use an installed local model. The CLI checks the model at `127.0.0.1:11434` and rejects cloud-tagged or remotely hosted models. After a verified result, it sends the browser, step number, verdicts, run counts and a structural summary of up to 40 edited lines. Source lines, names, commit IDs and expected or observed text stay out of the prompt. For example, two different property numbers indicate that the names differ. These are heuristics and can miss relevant edits.

Use a trusted local service. GhostBranch accepts a short plain text paragraph and labels it as an unverified hypothesis. A failed request or rejected response leaves the Git evidence intact. No code is applied.

## Live mirroring

```sh
node dist/cli.js mirror http://localhost:3000 http://localhost:3001
```

Use two trusted disposable local apps. The first Chromium window is the source. The second follows the supported [recording actions](flows.md). Interact with the source and watch the terminal for status. This mode works in memory and ends after 100 steps.

| Source key | Effect |
| --- | --- |
| F6 | Pause new candidate actions. An action already in progress can finish. Continue recording in the source. |
| F7 | Replace the candidate browser context and replay the entire recorded sequence, including actions taken while paused. |
| F8 | End the session and close both contexts. |

A failed action or text check pauses mirroring. A new browser context does not reset a server. **F7 repeats writes.** Avoid forms with real-world effects.

## Repeatability and deeper comparisons

Add these optional properties to a flow beside `steps`.

```json
{
  "controls": {
    "time": "2026-01-01T00:00:00Z",
    "seed": 42,
    "storage": { "demo-user": "sample-account" }
  },
  "inspect": {
    "dom": true,
    "accessibility": true,
    "jsonFields": ["total", "product.price", "items.0.quantity"]
  }
}
```

- `time` fixes the JavaScript date. Timers continue running. The unsigned 32-bit seed makes `Math.random` repeatable for each document. Native randomness and server time remain untouched.
- `storage` supplies string defaults to missing top-level local storage entries on document load. Use test values only.
- `dom` compares the body element hierarchy, tag names and disabled attributes. `accessibility` compares Playwright's ARIA snapshot line by line. The report retains first changed positions. These checks do not establish accessibility compliance.
- `jsonFields` compares only explicitly listed scalar fields of JSON responses up to 1 MB and fixtures. Dot-separated keys can include array indices. Missing fields differ from explicit null. Containers are treated as markers. The response comparison records a difference flag and discards the projected values. Screenshots, page text and errors may still expose displayed values. Use `--redact` for a shareable summary.
- These extra signals count toward `--fail-on any`. They never override a text check.

Install all engines using `npm run browsers`. Set `--browser chromium`, `--browser firefox` or `--browser webkit` for comparisons, benchmarks and hunts. Both sides always use the same engine.

### Performance measurements

```sh
node dist/cli.js compare HEAD HEAD --root examples/checkout --flow examples/checkout.flow.json --bench 5
```

Benchmark mode measures two passing journeys. One warm-up per side is excluded. The runner alternates the order, reuses the browser and starts each trial in a clean context. `benchmark.json` lists baseline then candidate, with raw samples, medians and nearest-rank p95. Choose 2–30 measured trials. Use a quiet host and repeat a surprising result.

Latency sums action times, including navigation and check retries. Explicit waits, settling delays and screenshots are excluded. Chromium reports used JavaScript heap bytes at the end of a journey. Firefox and WebKit return `null` for this metric. Heap usage is sensitive to garbage collection and measures only the JavaScript heap. This mode does not generate a visual report or automatically fail on timing differences.

## Reviewed data imports

Review files locally, obtain consent from affected people, remove identifiers and prepare synthetic values before import. The flag confirms the operator's decision at invocation. GhostBranch cannot verify anyone's consent or determine whether a file contains private data.

### HAR

```sh
node dist/cli.js import har reviewed.har https://app.example --consent --flow fixtures.local.json
```

Supply a sanitized HAR with only JSON GET entries from one origin. Each entry needs `request.method`, `request.url`, `response.status`, `response.content.mimeType` and `response.content.text`. Base64 JSON is supported. Duplicate routes, foreign origins and unsupported entries fail validation. Headers and cookies are discarded, but **query strings and JSON bodies are preserved** for replay. Copy the generated `fixtures` into your journey after review.

### Consent-based session import

The import format is deliberately narrow. It accepts a pre-sanitized event projection, never a raw recording or session cookie. Adapt your own event exporter to produce this shape.

```json
{
  "version": 1,
  "consent": true,
  "sanitized": true,
  "events": [
    { "action": "goto", "route": "shop" },
    { "action": "fill", "testId": "coupon", "sample": "discount" },
    { "action": "click", "testId": "apply" }
  ]
}
```

Keep the test data in a separate file.

```json
{ "routes": { "shop": "/checkout" }, "samples": { "discount": "SAVE20" } }
```

```sh
node dist/cli.js import session events.json samples.json --consent --flow imported.local.json
```

The importer requires both declarations and the CLI flag. It rejects raw values, unknown keys and missing samples. Add your own reviewed `expectText` checkpoint before hunting.

## Separate test backends with Docker Compose

```sh
node dist/cli.js compare HEAD HEAD --compose examples/backend/compose.yaml --flow examples/backend.flow.json --fail-on any
```

The [example backend](../examples/backend/) counts visits in SQLite. Each revision must independently show visit 1 then visit 2. Supply a trusted Compose file inside both revisions, with a `web` service exposing container port 3000 (or `--port`) on a dynamic `127.0.0.1` port. Give slow dependencies health checks. The runner sends `HEAD /` to test readiness.

GhostBranch uses distinct Compose project names. Use ordinary project-scoped local volumes and bridge networks. The runner rejects host bindings, external or shared resources, custom volume driver options, elevated permissions, host devices and ports exposed beyond loopback. It also rejects service secrets and configs, SSH forwarding and build secrets. The example runs as a non-root user with a read-only root filesystem and a writable SQLite volume.

On teardown the runner removes each project's services, volumes and locally built images. Use synthetic seed data and keep stacks away from shared production infrastructure. Compose files can execute arbitrary code. Inspect every selected revision first.

## Pull request reviews and retention

The [composite action](../action.yml) compares committed static sites in Chromium. See the [working workflow](../.github/workflows/review.yml). Use `pull_request` with read-only contents permission, a GitHub-hosted Linux runner, Node 24, a full checkout and `persist-credentials: false`. Do not pass secrets or use privileged events or self-hosted runners for untrusted contributions. For external projects pin the GhostBranch action to a reviewed commit SHA.

```yaml
- uses: pranavprasad25/GhostBranch@1a50dbf1c24fe265a6f34a4f3149df31f6319936
  with:
    base: ${{ github.event.pull_request.base.sha }}
    candidate: ${{ github.event.pull_request.head.sha }}
    flow: tests/checkout.json
    root: public
    fail-on: checks
    retention-days: '3'
```

The action takes full commit IDs and a regular flow file inside the checkout. It has no build, Compose or model input. It writes a job summary and uploads redacted HTML and JSON, including when the selected check fails. Retention defaults to three days and accepts 1–30 days within the repository's limits.

Local directories remain until you remove them. Use `--redact` at collection time to omit image files, names, actual text, paths and error details from comparison artifacts. A redacted hunt omits source, values, signatures and the exported script but retains commit IDs, verdicts and counts. Redaction cannot sanitize build output, original inputs, external logs or old reports. Keep sensitive files out of version control.
