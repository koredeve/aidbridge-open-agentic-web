# AidBridge — Project Status

**Branch:** `aidbridge-submission-check` (base commit `846d8e0`)  
**Remote:** `https://github.com/koredeve/aidbridge-open-agentic-web.git`

## Latest handoff
- **Demo complete.** The user reviewed the narrated 90-second cut. No new recording needed. See [Video Location](PUBLISHING.md#video-location) for the final file, gallery and draft. No public video URL recorded yet.
- **Hub fix verified locally.** Chat stayed in place on desktop and mobile during matching. The new link lets the student choose when to view results. The footage predates that link. Local scripted conformance passed; this does not verify a new production deployment.
- No release or submission authorized by these notes. Update this section with the verified commit, deployment and public links as they become available.

## Completed Work
- **Core Building Block (`@oaw/sly-consent-vault` v0.2.0):**
  - Implemented `SlyConsentVault` with browser-local `sly_data` storage, precision downgrading (`income_tier`, `gpa_band`), and boolean-only `getSchema()`.
  - Built `<oaw-consent-gate>` Shadow-DOM consent modal and `<oaw-leak-inspector>` outbound `window.fetch` monitor with `block-on-leak`, prompt-injection drill, and `oaw-privacy-audit-receipt/v1` export.
- **Multi-Origin OAW Architecture:**
  - Built `apps/stem-peer/` and `apps/housing-peer/` with OAW `bridge/action-bridge.html`, `/catalog.json`, `vercel.json` CORS `*` headers, and local-only deep-link draft handoff (`?program_id=`, `?stipend_id=`).
  - Built `apps/hub/` with live OAW Bridge + CORS `/catalog.json` retrieval, `validateCatalogRecord()` validation, provenance badges, 2-step `website_evaluate_matches` coordination, and What-If Privacy Simulator.
- **Local Dev & Test Suite:**
  - Configured Express 5 local server (`server.js`) mounting Hub and both peers on `http://127.0.0.1:3000`.
  - Verified `npm run lint` and `npm test` pass (`16/16` tests across `7` suites in `packages/sly-consent-vault/test.mjs` and `apps/hub/matcher.test.mjs`).
- **Initial Live Deployments:**
  - Hub: `https://hub-zeta-virid.vercel.app/`
  - STEM Peer: `https://stem-peer.vercel.app/`
  - Housing Peer: `https://housing-peer.vercel.app/`

## In Progress (Uncommitted Working Tree Changes)
There are currently **15 modified files** on `aidbridge-submission-check` awaiting review, commit, and redeploy:
- `README.md`, `metadata.json`, `server.js`
- `packages/sly-consent-vault/index.js`, `packages/sly-consent-vault/README.md`, `packages/sly-consent-vault/test.mjs`, `apps/hub/vendor/sly-consent-vault.js`
- `apps/hub/aidbridge_hub.hocon`, `apps/hub/aidbridge_hub.network.json`, `apps/hub/index.html`, `apps/hub/matcher.js`, `apps/hub/matcher.test.mjs`, `apps/hub/site-actions.js`, `apps/hub/site.js`, `apps/hub/styles.css`

## Outstanding Tasks
1. **Review release scope:** Review `git diff` and `git status`. The three new coordination files are separate from the 15 modified files. Confirm which files and branch to publish before committing or pushing.
2. **Update Vercel after approval:** The pending app changes affect the Hub. Neither peer directory changed; verify both peers rather than automatically redeploying them.
3. **Run Final Conformance Checks:** Run `../agentic-web/conformance/check_site.mjs` against all three live Vercel URLs after redeployment.
4. **Publish the finished demo after approval:** Confirm the intended YouTube channel, upload the narrated cut as Public, verify signed-out playback and record the URL in `PUBLISHING.md`.
5. **Submit Challenge Entry:** Complete final submission form with live URLs, repo link, `@oaw/sly-consent-vault` package notes, and demo video.
