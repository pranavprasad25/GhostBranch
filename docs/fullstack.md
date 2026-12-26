# Full-stack Studio

[Open Full-stack Studio](https://pranavprasad25.github.io/GhostBranch/fullstack/index.html) in desktop Chrome or Edge. Paste a public GitHub repository link and choose **Find commits**. Pick a baseline and candidate from the default branch, review the linked versions, then select **Build and compare**. No local installation or GitHub token is needed.

Use **Filter loaded commits** to search by message, date or SHA when there are more than two commits. The filter keeps both selections available. **Load older commits** extends the search through the default branch without clearing your comparison. Changing a selected revision requires a fresh trust check.

## Private repositories

1. Open [Private repositories](https://ghostbranch-studio-pranav.vercel.app/fullstack/index.html) in desktop Chrome or Edge. Choose **Sign in with GitHub** and authorize [GhostBranch Studio](https://github.com/apps/ghostbranch-studio).
2. If the project is missing, choose **Grant repository access**. Install the app on selected repositories, then return to Studio and choose **Refresh**. The app requests read-only repository contents and metadata. Organizations may require administrator approval.
3. Pick your repository and two commits from its default branch. Review the app folder, both commits and their dependencies before you choose **Build and compare**.

The Vercel function handles the token exchange and relays repository data. Studio uses an encrypted HTTP-only cookie for up to one hour. Reloading preserves the original expiry time. **Sign out** clears the private view across open Studio tabs in the same browser profile and requests token revocation. You can also manage installations in [GitHub settings](https://github.com/settings/installations).

The browser passes project files to StackBlitz WebContainers. The runtime receives no GitHub credentials from Studio. Repository files can still contain secrets, and build or app code can make external requests. Only run approved projects with synthetic data. Logs, reports and screenshots may include private information.

Maintainers can follow the [private Studio deployment guide](../docs/private-studio.md) to configure their own GitHub App.

## Try a working app

Choose **Try the record store**. This selects two real commits in GhostBranch and fills in the app folder and API path. Review the versions and check the trust box. The baseline server applies a coupon to a ₹1,000 order. The candidate adds ₹75 shipping. You should see ₹800 and ₹875 in both the page and the JSON responses. Use **Pixel diff** to locate the visual change.

## What runs

Each revision runs in its own [WebContainer](https://webcontainers.io/api) in your tab, one after the other. Studio downloads files at the selected SHA, installs package dependencies with `npm ci` if there is a package lock or `npm install` otherwise, runs `npm run build` when defined, and launches `npm start` or `npm run dev`. An app with no dependencies skips installation. Each server stops after that revision is captured. Use a lockfile to keep dependency versions consistent.

Choose a Node.js project that serves its interface and backend from one HTTP port. It must work from a clean folder using public packages and test data. Node-based server-rendered pages, JSON APIs and client-side applications with a Node backend are suitable. Private package registries, native addons, separate database services, Docker, multi-service stacks and non-Node servers are outside browser mode.

## Build settings

- **App folder** selects a self-contained subdirectory containing `package.json`. Files outside it are unavailable to the build.
- **Start script** defaults to start, then dev. Set **Port** if the app opens more than one listener. Studio sets `PORT` to 3000 by default and uses the first available server unless you specify a port.
- **Page path** defaults to `/`. The optional **API path** adds a same-origin GET after the final step. Use a read-only endpoint that returns small, public test data without credentials or redirects. Omit query strings and fragments.
- **Settle time** allows rendering and data requests to complete. Increase it for delayed updates. Each step uses this value.
- **Optional Studio journey** accepts a [browser journey](studio.md) starting at `goto /` with at most 30 steps, no fixtures and no cross-document navigation. The page path sets the opening route. Clicks and input events are synthetic. Use a text check to distinguish a broken behavior from an expected change.

## Read the comparison

Studio opens the first step with an error or failed check, or the first changed step if all checks pass. Select any other step to examine it. Use the expand button to wipe between the images and zoom in. Under **Step details**, choose **Hide matching sections** to focus on differences in requests, responses and text. Highlighting marks the block from the first changed line through the last.

Review the images, rendered text, page status, page errors and request paths. Studio shows up to 30 fetch or XHR requests per step without query strings. Add the API path to compare response bodies. JSON reports omit screenshots. Offline HTML reports include them. The DOM reconstruction can miss styles, canvas content and external assets. A difference on its own does not establish that a change is a bug.

## Limits and troubleshooting

- Each revision supports 400 files, 4 MB per file and 16 MB total. Git submodules, symlinks, LFS, truncated repository trees and unsupported paths can prevent loading. Studio skips Git metadata, GitHub configuration, environment files, local registry settings, dependency folders and common generated outputs.
- Each build and replay has a six-minute time limit. API responses and page text should each fit in 32,000 characters. A cold runtime can take a few minutes. Keep the tab open. Use **Stop** to cancel.
- If a server starts but the preview times out, check the selected port, page path and build log. Use an HTML route. Apps that prohibit embedding or instrumentation may not work. Desktop Chromium browsers need service workers, cross-origin isolation and access to StackBlitz and WebContainer domains. GitHub may limit anonymous requests.

## Trust and data

Only run revisions and dependencies you trust. Builds, install scripts, app code and test actions can make network requests, consume resources and change data. Use disposable test data. Never connect a production service or put secrets in a repository, route or flow. The app can influence what the preview reports.

GitHub receives repository, commit and file requests. The site uses StackBlitz WebContainers for browser execution. Package downloads and app traffic can contact other providers. Public builds need no credentials. Reports remain in the browser unless you export them. Review all exports before sharing.
