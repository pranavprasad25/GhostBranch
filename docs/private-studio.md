# Deploying private Full-stack Studio

The [public site](https://pranavprasad25.github.io/GhostBranch/) is static. [Private Studio](https://ghostbranch-studio-pranav.vercel.app/fullstack/index.html) runs on a separate HTTPS origin with a Node function at `/api/github`. That function handles sign-in, reads authorized GitHub resources and requests token revocation at sign-out. The browser builds both revisions. For the user workflow and privacy limits, see [Private repositories](fullstack.md#private-repositories).

## Register a GitHub App

1. Pick a dedicated production origin. If you host a fork, update `privateOrigin` in `web/fullstack/private.js`, the Studio links in `web/fullstack.html` and the public documentation. Use the same origin in the server configuration below.
2. In [GitHub developer settings](https://github.com/settings/apps), register a GitHub App. For the current deployment the callback is `https://ghostbranch-studio-pranav.vercel.app/api/github` and the setup URL is `https://ghostbranch-studio-pranav.vercel.app/fullstack/index.html`. Use exact URLs and enable redirection on installation updates.
3. Request read-only **Contents** and the required **Metadata** permission. Leave account and organization permissions empty. Disable webhooks, wildcard matching, device flow and OAuth during installation. Keep user token expiration enabled. Allow installation by any account for a public service. Users authorize the app in Studio and choose repositories on GitHub.
4. Set these production variables on the private deployment. Keep secrets in the hosting provider’s sensitive environment settings. The function does not use a GitHub App private key or a personal access token.

| Variable | Value |
| --- | --- |
| `GB_CLIENT_ID` | GitHub App client ID |
| `GB_CLIENT_SECRET` | GitHub App client secret |
| `GB_APP_SLUG` | App slug from `github.com/apps/<slug>` |
| `GB_SESSION_KEY` | 32 cryptographically random bytes encoded as 64 hex characters. Rotation invalidates all cookies. |
| `GB_ORIGIN` | Optional exact production origin without a trailing slash. Defaults to `https://ghostbranch-studio-pranav.vercel.app`. |

## Publish and verify

Run the following from a clean checkout with Node 22.14 or newer and a Vercel CLI signed into the intended project. On first use, link the staging directory to that project before deploying.

```sh
npm ci
npx playwright install chromium
npm run site:test
node --test test/private.test.mjs
node scripts/site/stage-private.mjs
cd .ghostbranch/auth-deploy
vercel link
vercel deploy --prod
```

Repeat the build, staging and private deployment after website or function changes. GitHub Pages publishes the public site separately. Keep local credentials, test artifacts, environment files and checkout history out of the deployment.

Open the production URL in a fresh browser profile. Verify **Sign in with GitHub** appears, sign in and grant access only to a disposable test repository. Refresh, choose two revisions, confirm the expected difference and sign out. Reload to confirm the session has ended. A missing app configuration shows the temporary access form. Browser tests use synthetic GitHub responses so they never require production credentials.

Avoid recording cookies, callback query strings, repository data or response bodies in diagnostics. Restrict access to production logs. If credentials are exposed, rotate the client secret and session key, redeploy and revoke the affected GitHub authorizations.
