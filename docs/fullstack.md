# Full-stack Studio

[Open Full-stack Studio](https://pranavprasad25.github.io/GhostBranch/fullstack/index.html) in desktop Chrome or Edge. Paste a public GitHub repository link and choose **Find commits**. Pick a baseline and candidate from the default branch, review the linked versions, then select **Build and compare**. No local installation or GitHub token is needed.

## Try a working app

Choose **Try the record store**. This selects two real commits in GhostBranch and fills in the app folder and API path. Review the versions and check the trust box. The baseline server applies a coupon to a ₹1,000 order. The candidate adds ₹75 shipping. You should see ₹800 and ₹875 in both the page and the JSON responses. Use **Pixel diff** to locate the visual change.

## What runs

Each revision runs in its own [WebContainer](https://webcontainers.io/api) in your tab, one after the other. Studio downloads files at the selected SHA, installs package dependencies with `npm ci` if there is a package lock or `npm install` otherwise, runs `npm run build` when defined, and launches `npm start` or `npm run dev`. An app with no dependencies skips installation. Each server stops after that revision is captured. Use a lockfile to keep dependency versions consistent.

Choose a Node.js project that serves its interface and backend from one HTTP port. It must work from a clean folder using public packages and test data. Node-based server-rendered pages, JSON APIs and client-side applications with a Node backend are suitable. Private repositories, native addons, separate database services, Docker, multi-service stacks and non-Node servers are outside browser mode.

## Build settings

- **App folder** selects a self-contained subdirectory containing `package.json`. Files outside it are unavailable to the build.
- **Start script** defaults to start, then dev. Set **Port** if the app opens more than one listener. Studio sets `PORT` to 3000 by default and uses the first available server unless you specify a port.
- **Page path** defaults to `/`. The optional **API path** adds a same-origin GET after the final step. Use a read-only endpoint that returns small, public test data without credentials or redirects. Omit query strings and fragments.
- **Settle time** allows rendering and data requests to complete. Increase it for delayed updates. Each step uses this value.
- **Optional Studio journey** accepts a [browser journey](studio.md) starting at `goto /` with at most 30 steps, no fixtures and no cross-document navigation. The page path sets the opening route. Clicks and input events are synthetic. Use a text check to distinguish a broken behavior from an expected change.

## Read the comparison

Review the images, rendered text, page status, page errors and request paths. Studio shows up to 30 fetch or XHR requests per step without query strings. Add the API path to compare response bodies. JSON reports omit screenshots. Offline HTML reports include them. The DOM reconstruction can miss styles, canvas content and external assets. A difference on its own does not establish that a change is a bug.

## Limits and troubleshooting

- Each revision supports 400 files, 4 MB per file and 16 MB total. Git submodules, symlinks, LFS, truncated repository trees and unsupported paths can prevent loading. Studio skips Git metadata, GitHub configuration, environment files, local registry settings, dependency folders and common generated outputs.
- Each build and replay has a six-minute time limit. API responses and page text should each fit in 32,000 characters. A cold runtime can take a few minutes. Keep the tab open. Use **Stop** to cancel.
- If a server starts but the preview times out, check the selected port, page path and build log. Use an HTML route. Apps that prohibit embedding or instrumentation may not work. Desktop Chromium browsers need service workers, cross-origin isolation and access to StackBlitz and WebContainer domains. GitHub may limit anonymous requests.

## Trust and data

Only run revisions and dependencies you trust. Builds, install scripts, app code and test actions can make network requests, consume resources and change data. Use disposable test data. Never connect a production service or put secrets in a repository, route or flow. The app can influence what the preview reports.

GitHub receives repository, commit and file requests. The site uses StackBlitz WebContainers for browser execution. Package downloads and app traffic can contact other providers. Studio does not require credentials or upload a report to GhostBranch. Reports and logs may include page text, images, request paths and API data. Review all exports before sharing.
