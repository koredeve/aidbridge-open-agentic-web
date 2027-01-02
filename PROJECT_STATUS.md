# AidBridge — Project Status

**Branch:** `aidbridge-submission-check` (commit `bff0359`, fast-forwarded to `origin/main`)  
**Remote:** `https://github.com/koredeve/aidbridge-open-agentic-web.git`

## Latest handoff
- **GitHub & Vercel Hub released (`bff0359`).** Ran `npm run sync:vendor && npm run lint && npm test` (16/16 passing), committed all 15 modified files + 3 coordination docs (`GEMINI.md`, `PROJECT_STATUS.md`, `PUBLISHING.md`), pushed `aidbridge-submission-check` and `main`, and deployed `apps/hub/` to `https://hub-zeta-virid.vercel.app/` (`hub` project).
- **Live verification & conformance PASS.** Confirmed `HTTP/2 200` and `Access-Control-Allow-Origin: *` on all three manifests, and ran `../agentic-web/conformance/check_site.mjs` against `https://stem-peer.vercel.app/`, `https://housing-peer.vercel.app/`, and `https://hub-zeta-virid.vercel.app/` — all three passed Stage 1 criteria (`CONFORMANCE_OTARI_API_KEY` not set, so real Otari model request skipped).
- **YouTube video published (Public):** `https://youtu.be/oA_761R2Q1A` on `Kelight` (`@Kelight-tn5cq`, `kelightsub@gmail.com`). Recorded in `PUBLISHING.md`.
- **Devpost submission complete:** Submitted to Open Agentic Web Challenge at `https://devpost.com/software/aidbridge-wcujmo` (edit URL: `https://devpost.com/submit-to/32026-open-agentic-web-challenge/manage/submissions/1374934-aidbridge/edit`). Includes `https://hub-zeta-virid.vercel.app/`, `matches.png` screenshot, `@oaw/sly-consent-vault` tool details, 5 gallery screenshots, and `https://youtu.be/oA_761R2Q1A`.
- **Demo complete.** The user reviewed the narrated 90-second cut. No new recording needed. See [Video Location](PUBLISHING.md#video-location) for the final file, gallery and draft. No public video URL recorded yet.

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
- None — all release, conformance, YouTube upload, and Devpost submission steps are complete.
  - [x] **Review release scope:** Committed `bff0359` and pushed `aidbridge-submission-check` + `main`.
  - [x] **Update Vercel after approval:** Deployed `apps/hub/` to `https://hub-zeta-virid.vercel.app/`; verified both peers (`stem-peer`, `housing-peer`).
  - [x] **Run Final Conformance Checks:** `conformance/check_site.mjs` passed Stage 1 criteria on all 3 live URLs.
  - [x] **Publish the finished demo after approval:** Uploaded Public to `Kelight` (`kelightsub@gmail.com`) at `https://youtu.be/oA_761R2Q1A`.
  - [x] **Submit Challenge Entry:** Submitted at `https://devpost.com/software/aidbridge-wcujmo`.
