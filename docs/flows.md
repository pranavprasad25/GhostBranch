# Writing a journey

A flow is a UTF-8 JSON file. Flows, HAR files, session projections and mappings have a 16 MiB limit per input. The first step opens a path on each of the two origins. GhostBranch moves through the remaining steps in order and waits for both sides before taking each pair of screenshots.

## Record a starting point

Start a trusted local app with test data. From your built GhostBranch checkout run this command, adjusting the port to your app.

```sh
node dist/cli.js record http://localhost:3000/cart --flow cart.local.json
```

1. In the new Chromium window, use the app as usual. The recorder supports ordinary clicks, typing, single-select changes, Enter in an input and wheel scrolling on the document.
2. Hold **Alt** and click a visible text element to add an `expectText` check. The recorder consumes that click. Choose the smallest meaningful element, such as the order total.
3. Press **F8** to save or close the page. The terminal prints each captured action. Recording also stops at 100 steps. Existing files are never replaced.
4. Review the JSON. Rename the journey, give important steps a `title`, remove accidental clicks and replace positional CSS with stable test IDs or accessible names. Add new fixtures or masks as needed.

Use the main tab only. A click that navigates in the same tab is replayed as a click. Typing a second URL in the address bar is not recorded. Use another `goto` for that. Browser chrome, popups, frames, drag-and-drop, uploads, custom keyboard shortcuts and hover states are outside the recorder's scope. The initial URL can have a path and a simple hash route. Credentials, queries and fragment parameters are rejected. Put synthetic query strings in a reviewed flow if needed.

The recorder reserves a new file before launching the browser. An interrupted recording can leave an empty file. Choose a fresh filename to retry.

The recorder skips password and file inputs, common sensitive autocomplete fields and elements inside `[data-ghostbranch-private]`. Ordinary typed values, selected text and the initial path and hash are saved. Use synthetic data throughout. An application that reflects private data elsewhere can still expose it in a recording or report. This repository ignores `*.local.json` by default.

## Write or edit by hand

The [checkout flow](../examples/checkout.flow.json) runs against the included [static site](../examples/checkout/index.html). This shorter example demonstrates the schema.

```json
{
  "name": "Search",
  "viewport": { "width": 1200, "height": 760 },
  "timeoutMs": 4000,
  "settleMs": 120,
  "mask": [".clock"],
  "fixtures": [
    { "path": "/api/search?q=vinyl", "json": { "count": 3 } }
  ],
  "steps": [
    { "action": "goto", "path": "/catalog" },
    { "action": "fill", "target": { "label": "Search" }, "value": "vinyl" },
    { "action": "press", "target": { "label": "Search" }, "key": "Enter" },
    { "action": "visible", "target": "#results" },
    { "action": "expectText", "target": { "testId": "count" }, "value": "3 results" }
  ]
}
```

Only `name` and `steps` are required. Unknown keys fail validation. The defaults shown above apply to the viewport, action timeout and settling period. Both lists default to empty.

| Field | Meaning |
| --- | --- |
| `viewport` | CSS pixels. Width 320–2560, height 240–1600. |
| `timeoutMs` | Playwright action timeout, 100–30000 ms. Text checks retry within this period. |
| `settleMs` | Additional delay after both actions finish, 0–2000 ms. Prefer a visible checkpoint for asynchronous content. |
| `mask` | Up to 40 additional CSS selectors covered by solid rectangles on both images. Password and file inputs, payment and one-time-code autocomplete fields, and `[data-ghostbranch-private]` are masked automatically. Layout changes can still move the rectangles. |
| `fixtures` | Up to 100 JSON responses keyed by verb and exact path including query order. Default method `GET` and status `200`. |
| `steps` | One to 100 actions. Use `title` on any step to customize its timeline label. |

### Actions

| Action | Fields | Effect |
| --- | --- | --- |
| `goto` | `path` | Navigate on the same origin. Start with a single slash. An unsuccessful document response fails the step. |
| `click` | `target` | Click a unique actionable element. |
| `fill` | `target`, `value` | Replace a field's contents. An empty string clears it. |
| `press` | `target`, `key` | Send a Playwright key such as `Enter` or `Control+a`. |
| `select` | `target`, `value` | Choose a native select option by value. |
| `scroll` | `y`, optional `x` | Scroll to an absolute document position. Both coordinates are nonnegative integers. |
| `visible` | `target` | Wait until the element is visible. |
| `expectText` | `target`, `value` | Wait for visibility, trim outer whitespace from rendered text, then compare exactly. |
| `wait` | `ms` | Pause for 1–5000 ms. Use sparingly. |

Targets resolve to exactly one element. Prefer a stable locator when a page is likely to change.

- `{ "testId": "total" }` matches `data-testid="total"`.
- `{ "label": "Coupon" }` matches a field's exact label.
- `{ "role": "button", "name": "Apply" }` matches the exact accessible name. Supported roles are `button`, `checkbox`, `combobox`, `heading`, `link`, `menuitem`, `option`, `radio`, `searchbox`, `switch`, `tab` and `textbox`.
- `"#cart output"` is a CSS selector.

### Network behavior

Each side gets the same fixture list. Supported verbs are `GET`, `POST`, `PUT`, `DELETE` and `PATCH`. Use the browser's serialized pathname and query string, including query order. Encode spaces and non-ASCII characters, omit fragments and remove dot segments. For example, use `/caf%C3%A9?size=large` for a request from `/café?size=large#menu`. GhostBranch rejects fixture paths the browser would rewrite. Request bodies are not used for matching.

Unmatched same-origin requests go to the site, including writes. Use isolated test data or mock the routes. GhostBranch blocks off-origin requests and redirects in the browser routing layer, blocks service workers and closes WebSockets. Use local assets. External CDNs, cross-origin APIs, streaming requests and apps that need live sockets may fail. This routing policy is a reproducibility aid, not an OS sandbox.

## Read a run

- Each step has a baseline and a candidate. `passed` means the action or check succeeded. `failed` records a text mismatch and allows later steps. `error` records an action failure such as a missing button. Later steps on that side become `blocked`. The other side continues.
- `firstDifference` is the first changed image above tolerance, outcome, pathname, HTTP event set or browser error set. Request order is ignored and duplicates count. Query strings, hashes, headers and response bodies are excluded from HTTP comparisons.
- `firstFailure` is the first failed check or action error on **either** side. `firstRegression` is the first failed step where the baseline passed. These fields are one-based or `null`. A shared failure needs investigation even if the screenshots match.
- Console errors, uncaught exceptions and HTTP activity appear under each screenshot. They are evidence for review. Add explicit checks to enforce expectations. The report caps each event list at 200 entries per step and each event at 400 characters.
- Pixelmatch uses a per-pixel threshold of 0.1 and its default antialiasing handling. `--tolerance 0.5` permits up to 0.5% changed pixels on each frame. The pixel counts are still reported.

For optional structural checks, response comparisons, fixed dates and seeded randomness, see [repeatability controls](investigations.md#repeatability-and-deeper-comparisons).

The runner captures what is visible at each checkpoint. A changed number could appear at step 4 and fail a named check at step 5. Neither step number identifies the commit that caused it. To investigate a failed text check, [run a history search](investigations.md).

## Troubleshooting

**Missing web root** — Both commits need an `index.html` at the selected root. Use `--build --root dist` for a trusted npm frontend or compare two running local servers. A development server may need its hot-reload client disabled.

**Unexpected differences** — Run the same revision against itself. Check dynamic timestamps, random IDs, fonts, changing data, animation and late requests. Mask noisy fields or add a fixture and a visible checkpoint. Browser contexts isolate storage but cannot reset a shared backend.

**Browser executable missing** — Run `npm run browser` after installing or upgrading dependencies. On Linux use `npx playwright install --with-deps chromium` if system libraries are missing. `GHOSTBRANCH_CHROMIUM` can point at a compatible custom executable for development.

**Interrupted build** — The CLI requests cleanup for SIGINT and SIGTERM. An active npm command may need to exit first. A hard kill, locked files or power loss can leave temporary checkouts. Inspect `git worktree list` and confirm the path belongs to the interrupted run before removing anything. Choose a fresh `--out` directory for the next attempt.
