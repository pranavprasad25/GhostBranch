# Browser studio

[Open Studio](https://pranavprasad25.github.io/GhostBranch/studio.html) to compare static pages without installing anything or creating an account. [Full-stack Studio](https://pranavprasad25.github.io/GhostBranch/fullstack/index.html) builds public and private Node.js apps in your browser. The CLI supports Docker Compose, local servers and full Playwright automation.

## Try a real comparison

1. Keep **Checkout demo** selected and choose **Run comparison**. Studio loads fresh versions of the store and replays five actions using a local coupon fixture.
2. Select step 2 to see the button change. Choose **Pixel diff** to highlight the change in pink. Step 5 checks the actual price.
3. Choose **Trace first failure**. Studio replays the checkpoint twice on each of three versions. The second version still charges ₹800. The third reads the wrong response field and charges ₹1,000.
4. Download the **Offline report** to review the side-by-side images later. **Report JSON** gives you the results without images.

## Use your own pages

- **Local HTML** accepts one HTML document per side. Select linked CSS and classic JavaScript files alongside the HTML in the same picker. Studio matches them by filename. Use distinct names. To trace a change, include up to ten self-contained intermediate HTML files. Name them in chronological order, for example `01.html`, `02.html` and `03.html`.
- **Public GitHub** accepts an `owner/repo`, the path of a committed HTML page and two branches, tags or commit IDs. The same path must exist at each selected revision. The site reads public data directly from GitHub without credentials. Network errors and GitHub API limits can interrupt a run.
- **Include first-parent history** checks up to twelve versions, including both endpoints. Start with a short range. Studio follows first-parent links through the GitHub comparison and declines a missing or oversized chain. Without this option it can verify only the two endpoints.
- Each page may reference up to eight CSS or classic JS files by relative or root-relative path. Use paths without spaces or parent directory segments. The limit is 1 MB per file and 2 MB of linked code per page. Embed images and fonts with data URLs. Remote assets, modules, other frames, navigation between documents, storage-dependent apps and backend calls are outside this mode.

## Record a journey

Choose **Load versions**, then **Record journey**. Work in the baseline preview. Studio mirrors clicks, document scrolling by wheel or touch, form entries, choices and Enter in an input. Choose **Pick text check**, then click a short visible result in the baseline to set the expected text. Choose **Finish recording** to rerun the captured steps on fresh copies. Recording replaces the current journey. **Save flow** keeps a local JSON copy for reuse.

**Import flow** accepts a [journey JSON file](flows.md) up to 500 KB and starts a new comparison. Start with `goto /`. Use up to 30 steps, including clicks, fill, select, Enter, visible, expectText, scroll and wait. A flow can set a viewport from 320 × 240 to 1440 × 1000, a settle delay, CSS masks and up to 50 JSON fixtures for relative fetch requests. Studio supports simple CSS selectors, test IDs, labels and common roles. It uses synthetic events and reads text after each preceding step settles. Use explicit waits for asynchronous changes. CLI-only controls and inspection settings are unsupported.

## Read the evidence

Select a step or use the left and right arrow keys in the comparison. **Pixel diff** keeps the changes highlighted as you switch steps. Open **Inspect images** with the expand button to compare the originals, drag the wipe across the page or zoom into the diff. Drag to pan when zoomed in. Choose the zoom percentage to fit the images again. Press Escape to close the inspector.

The visual comparison reconstructs the DOM at each step. It can miss canvas content, scrolling, shadows, external images, pseudo-elements or animations. A missing image does not count as a visual match. Studio compares the selected text directly, independently of pixel differences.

Tracing uses the first candidate-only failed text check. Each supplied version runs twice from a fresh page. Studio reports an inconclusive result for missing controls, an unstable outcome, a later passing version or conflicting failures. A local file sequence establishes a boundary only among the files supplied.

## Trust and privacy

Use pages and scripts you trust and disposable test data. Previews run with an opaque origin in sandboxed frames. Their content policy blocks external asset and API requests. Local files are processed in the tab. The GitHub option requests the repository, revisions and file paths from GitHub. A browser sandbox cannot guarantee that arbitrary code will behave safely or avoid freezing a tab.

Ordinary input values are recorded. Sensitive controls are skipped and common private fields are hidden in reconstructed images, but reflected content elsewhere may still appear. Check exported flows and reports before sharing. Refreshing the page clears the in-memory run.
