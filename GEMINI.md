# AidBridge + `@oaw/sly-consent-vault` — Gemini Instructions

## Shared handoff
Read `PROJECT_STATUS.md` at the start of each session. Before publishing, read `PUBLISHING.md` for the final narrated video and submission materials. Check the current branch and working tree; preserve other contributors’ changes. After a task, update the status with verified results and any remaining steps. These notes are not authorization to commit, push, merge, deploy, spend credits, upload media or submit an entry. Get the user's approval for the relevant action first.

## Project Background
**AidBridge** is an Open Agentic Web (OAW) Challenge entry demonstrating **browser-local financial aid and eligibility matching** across independent peer sites with explicit user consent and auditable AI data sharing.

Instead of forcing applicants to surrender raw personal records (GPA, household income, residency, enrollment status) to centralized portals or external LLM prompts, AidBridge keeps sensitive data in browser-local `sly_data` storage and only exposes precision-downgraded or user-approved fields after explicit consent.

## Repository Architecture
- **`packages/sly-consent-vault/` (`@oaw/sly-consent-vault`)** — Reusable MIT-licensed building block (`v0.2.0`):
  - `SlyConsentVault`: browser-local `sly_data` storage, precision downgrading (`income` → `income_tier`, `gpa` → `gpa_band`), and boolean-only `getSchema()`.
  - `<oaw-consent-gate>`: centered Shadow-DOM modal listing requested fields, intended peer origins, and usage purpose.
  - `<oaw-leak-inspector>`: tab-level `window.fetch` monitor with `block-on-leak` interception, prompt-injection attack drill, and redacted JSON audit receipt export (`oaw-privacy-audit-receipt/v1`).
- **`apps/hub/`** — AidBridge Student Hub (`aidbridge_hub.hocon` → `aidbridge_hub.network.json`):
  - Live peer catalog retrieval (primary OAW `ActionBridgeClient` hidden iframe, secondary live CORS `fetch` of `/catalog.json`, `validateCatalogRecord()` schema validation, session caching, and provenance badges).
  - 2-step AI coordination via `website_evaluate_matches` (`max_steps: 6`) and local deterministic scoring (`apps/hub/matcher.js`).
  - What-If Privacy Simulator (`0 bytes sent over network`) with 5 per-criterion explainability pills per opportunity.
  - Vendored copy of `packages/sly-consent-vault/index.js` at `apps/hub/vendor/sly-consent-vault.js` (synced via `npm run sync:vendor`).
- **`apps/stem-peer/`** — Independent STEM Merit Foundation peer (`stem_grant_peer.hocon`), exposing `list_programs` via OAW `bridge/action-bridge.html`, `/catalog.json`, and local-only `?program_id=` draft deep-linking.
- **`apps/housing-peer/`** — Independent Civic Housing Stipend Board peer (`housing_aid_peer.hocon`), exposing `list_stipends` via OAW `bridge/action-bridge.html`, `/catalog.json`, and local-only `?stipend_id=` draft deep-linking.
- **`server.js`** — Local Express 5 development server (`http://127.0.0.1:3000`) serving Hub at `/` and peers under `/peers/stem-peer/` and `/peers/housing-peer/` with CORS `*` and `/healthz`.

## Critical Engineering Invariants
1. **Sync Vendored Package:** After any edit to `packages/sly-consent-vault/index.js`, always run `npm run sync:vendor` so `apps/hub/vendor/sly-consent-vault.js` stays identical.
2. **Privacy Invariant:** Never ask users to paste raw GPA, household income, or PII into chat; never echo private student values in assistant replies or outbound peer queries (`max_request_chars: 140` in `apps/hub/agent-manifest.json`).
3. **HOCON → Network Sync:** If you edit `*.hocon` files, rebuild the corresponding `*.network.json` and `agent-manifest.json` using `../agentic-web/skills/agentify-website/scripts/build_network.mjs`.
4. **Security Scope Honesty:** `<oaw-leak-inspector>` monitors recognized outbound `window.fetch` payloads in the active tab; do not claim protection against untrusted browser extensions, device compromise, or manually pasted chat PII.
5. **Catalog Honesty:** The 10 demo opportunities (5 STEM, 5 Housing) are demonstration data, not real awards.

## Standard Verification Commands
```bash
# Sync vendor, syntax-check all JS modules, and run unit tests (Node >= 22)
npm run sync:vendor && npm run lint && npm test

# Start local Hub + mounted peers on http://127.0.0.1:3000/
npm run dev

# Rebuild OAW networks from HOCON sources
BUILD=../agentic-web/skills/agentify-website/scripts/build_network.mjs
node "$BUILD" apps/stem-peer/stem_grant_peer.hocon --manifest apps/stem-peer/agent-manifest.json
node "$BUILD" apps/housing-peer/housing_aid_peer.hocon --manifest apps/housing-peer/agent-manifest.json
node "$BUILD" apps/hub/aidbridge_hub.hocon --manifest apps/hub/agent-manifest.json

# Run upstream OAW conformance checker (add --scripted-only for no-credit rehearsal)
cd ../agentic-web
node conformance/check_site.mjs https://stem-peer.vercel.app/
node conformance/check_site.mjs https://housing-peer.vercel.app/
node conformance/check_site.mjs https://hub-zeta-virid.vercel.app/
```
