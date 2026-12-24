# GhostBranch security

## Report a vulnerability

[Open a private security report](https://github.com/pranavprasad25/GhostBranch/security/advisories/new). Include the commit or version, operating system, affected command, expected behavior, impact and a minimal reproduction with synthetic data. Leave credentials, customer data, private repositories and real recordings out of the report. Keep vulnerability details out of public issues and pull requests.

Security fixes land on `main`. Use the current source for the latest protections. Older archives, including v0.2.0, retain the behavior they shipped with.

## Before running a comparison

Full-stack Studio runs Node.js apps with StackBlitz WebContainers. Only run reviewed commits and dependencies. Package lifecycle scripts, builds, app code and replayed actions have network access. Keep production services and credentials out of both revisions. Treat logs and exported page text, images and API bodies as potentially sensitive. See the [full-stack guide](https://pranavprasad25.github.io/GhostBranch/docs.html#fullstack).

Public comparisons require no sign-in. The dedicated private Studio uses a read-only GitHub App when configured. Its Vercel function processes OAuth tokens and private file responses. The browser stores the encrypted session in a Secure, HTTP-only cookie. Sign out when finished. Temporary fine-grained tokens, available before app registration, are sent directly from the tab to GitHub. Use only selected repositories and read-only Contents access, then revoke the token on GitHub. Never provide account passwords, classic tokens or credentials for a private package registry.

Browser Studio executes trusted static pages in isolated frames with scripts enabled and network restrictions. Use only code you have reviewed. Test with synthetic data. A page may still consume resources or repeat sensitive text outside masked controls. GitHub mode contacts GitHub about the selected public repository. See the [Studio guide](https://pranavprasad25.github.io/GhostBranch/docs.html#studio).

- Use a disposable test account, synthetic inputs and a separate database. Mirroring, benchmarking and history searches repeat actions and can repeat writes.
- Review both revisions and every commit in a hunt range. Worktrees share Git metadata. Builds run with the caller's permissions. Docker Compose can execute arbitrary code and read host configuration. Use an isolated machine without credentials for unfamiliar projects.
- Serve only the public build directory. Anyone with access to the local loopback port may be able to read its files. GhostBranch rejects links in static requests and restricts browser requests to the test origin. These measures do not sandbox the app or its backend.
- Use a trusted local Ollama service only. The optional model receives edit summaries and test outcomes. It cannot change the regression verdict. See the [investigation guide](docs/investigations.md).

## Keep artifacts private

Use `--redact` before running a comparison or hunt for sharing. Redacted hunts retain commit IDs. Redaction cannot remove information from existing files, build logs or third-party services.

Recordings and generated tests can contain ordinary input values. Unredacted reports may include screenshots, assertions, paths, console errors and source patches. Automatic screenshot masks cover common sensitive controls and `[data-ghostbranch-private]`. Check for reflected text elsewhere. Only open reports from trusted sources.

Keep local flows in `*.local.json` files and outputs under `.ghostbranch/`. New private output files use owner-only permissions on POSIX. On Windows, choose a folder with appropriate access controls. Review files before sharing or syncing them.

## CI and dependencies

Use read-only tokens, an ephemeral GitHub-hosted runner, a pinned action commit, and `persist-credentials: false`. Keep secrets out of pull request jobs. The supplied action uploads redacted artifacts for three days by default.

[Security checks](https://github.com/pranavprasad25/GhostBranch/actions/workflows/security.yml) scan Git history with Gitleaks and audit npm dependencies on pushes to `main`, pull requests and a weekly schedule. Run `npm audit --include=dev`, `npm test` and `npm run check:package` locally before distribution. The package check verifies the file list, installs the archive in a temporary directory, exercises the demo and writes a SHA-256 checksum.
