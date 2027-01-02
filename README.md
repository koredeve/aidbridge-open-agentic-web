# AidBridge + `@oaw/sly-consent-vault`

> **Open Agentic Web Challenge Entry** — Browser-local financial aid and eligibility matching across independent peer sites with explicit consent and auditable AI data sharing.

- **Demo Video:** https://youtu.be/oA_761R2Q1A
- **Devpost Submission:** https://devpost.com/software/aidbridge-wcujmo

Scholarships and housing stipends are the first demonstration use case for a broader pattern: **privacy-preserving eligibility infrastructure** that independent organizations (universities, foundations, NGOs, public benefits agencies) can plug into without forcing applicants to repeatedly surrender raw personal records to chatbots or centralized portals.

## Live Deployments (HTTPS + CORS `*`)

- **AidBridge Hub:** https://hub-zeta-virid.vercel.app/
  - Manifest: https://hub-zeta-virid.vercel.app/agent-manifest.json
  - Network: https://hub-zeta-virid.vercel.app/aidbridge_hub.network.json
- **STEM Merit Foundation Peer:** https://stem-peer.vercel.app/
  - Manifest: https://stem-peer.vercel.app/agent-manifest.json
  - Live Catalog: https://stem-peer.vercel.app/catalog.json
- **Civic Housing Stipend Board Peer:** https://housing-peer.vercel.app/
  - Manifest: https://housing-peer.vercel.app/agent-manifest.json
  - Live Catalog: https://housing-peer.vercel.app/catalog.json

## Architecture

1. **`packages/sly-consent-vault/` (`@oaw/sly-consent-vault`)** — Reusable MIT-licensed building block ([developer guide](./packages/sly-consent-vault/README.md)):
   - `SlyConsentVault`: browser-local `sly_data` storage with precision downgrading (`income` → `income_tier`, `gpa` → `gpa_band`) and boolean-only `getSchema()`.
   - `<oaw-consent-gate>`: centered Shadow-DOM modal listing requested fields, intended peer origins and how match results will be used.
   - `<oaw-leak-inspector>`: tab-level `window.fetch` monitor with `block-on-leak` interception, prompt-injection attack drill, and redacted JSON audit receipt export (`oaw-privacy-audit-receipt/v1`).
2. **`apps/stem-peer/`** — Independent STEM Merit Foundation origin exposing public `list_programs` over OAW `bridge/action-bridge.html` and `/catalog.json`, plus `local-only` deep-linked draft creation (`?program_id=`).
3. **`apps/housing-peer/`** — Independent Civic Housing Stipend Board origin exposing public `list_stipends` over OAW `bridge/action-bridge.html` and `/catalog.json`, plus `local-only` deep-linked draft creation (`?stipend_id=`).
4. **`apps/hub/`** — AidBridge Hub featuring:
   - **Live Peer Catalog Retrieval:** Primary retrieval via OAW `ActionBridgeClient` hidden iframe, secondary live CORS fetch of `/catalog.json`, schema validation via `validateCatalogRecord()`, session caching, and explicit UI provenance badges (`Live OAW Bridge`, `Live Peer Catalog`, `Cached Peer Snapshot`, or `Offline Fallback Data`).
   - **Streamlined 2-Step AI Coordination:** Standard matching requests call `website_evaluate_matches` once (`max_steps: 6`), which checks vault presence, prompts `<oaw-consent-gate>` before contacting the selected peers, fetches live catalogs, and scores locally before the LLM summarizes results. Two calls is the goal, not a guarantee. Catalogs are demonstration data, not real awards.
   - **What-If Privacy Simulator:** Instant local GPA/income-tier re-scoring (`0 bytes sent over network`) with 5 per-criterion explainability pills per opportunity.

## Run the demo without cloud credits

With Node.js 22+ and npm, run `npm install` followed by `npm run dev`. Open `http://127.0.0.1:3000/` and choose **Load Sample Profile**. Use **Fetch Peer Criteria & Match Locally** to try the consent flow without a model. Denying should send no peer requests. Approving with the defaults should show nine matches worth $28,400 across the ten demo records. Check both source badges: a cached or offline result does not demonstrate live retrieval.

For chat, use a running local Ollama server with a tool-capable model. In the local Hub's assistant settings, enter `http://127.0.0.1:11434/v1` for the router, `ollama` as the local placeholder key and the installed model name (tested with `qwen3.5:9b`). Apply, then ask **“Match my STEM grants and housing stipends. Report only the number matched and total potential aid.”** Approve only the fields you want scored. A public HTTPS page may not be allowed to contact a loopback model; use the local Hub instead of relaxing browser permissions.

## Local Verification & Conformance

```bash
# 1. Sync vendored package & run full unit test suite
npm run sync:vendor && npm test

# 2. Rebuild OAW networks from HOCON sources
BUILD=../agentic-web/skills/agentify-website/scripts/build_network.mjs
node "$BUILD" apps/stem-peer/stem_grant_peer.hocon --manifest apps/stem-peer/agent-manifest.json
node "$BUILD" apps/housing-peer/housing_aid_peer.hocon --manifest apps/housing-peer/agent-manifest.json
node "$BUILD" apps/hub/aidbridge_hub.hocon --manifest apps/hub/agent-manifest.json

# 3. Run the upstream checker against live URLs. Add --scripted-only for a
# no-credit rehearsal; this skips the real provider check and is not judging.
cd ../agentic-web
node conformance/check_site.mjs https://stem-peer.vercel.app/
node conformance/check_site.mjs https://housing-peer.vercel.app/
node conformance/check_site.mjs https://hub-zeta-virid.vercel.app/
```

## Privacy & Consent Design

- **Zero-Raw-PII Prompts:** Sensitive applicant attributes (GPA, household income, residency, enrollment) stay in browser-local `sly_data` storage and are never required in chat prompts.
- **Scoped Consent & Precision Downgrading:** Before contacting peers, `<oaw-consent-gate>` lists the exact fields, intended peer origins, and usage purpose, allowing the user to substitute downgraded brackets (`gpa_band`, `income_tier`) or deny access (sending `0` peer requests).
- **Auditable Outbound Requests:** `<oaw-leak-inspector>` monitors recognized outbound `window.fetch` payloads in the active tab, blocks leaks (`block-on-leak`), and exports redacted `oaw-privacy-audit-receipt/v1` JSON receipts.

## Security Scope Note

`<oaw-leak-inspector>` monitors recognized outbound `window.fetch` payloads in the active browser tab against sensitive vault values and records session audit receipts. It demonstrates auditable browser-local AI data sharing and does not claim protection against untrusted browser extensions, device compromise, or raw personal data manually pasted into external chat prompts.
