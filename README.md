# AidBridge + `@oaw/sly-consent-vault`

> **Open Agentic Web Challenge Entry** — Browser-local financial aid and eligibility matching across independent peer sites with explicit consent and auditable AI data sharing.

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
   - `<oaw-consent-gate>`: centered Shadow-DOM modal showing allowed vs. hidden fields and exact `<140`-char non-PII outbound peer snippets.
   - `<oaw-leak-inspector>`: tab-level `window.fetch` monitor with `block-on-leak` interception, prompt-injection attack drill, and redacted JSON audit receipt export (`oaw-privacy-audit-receipt/v1`).
2. **`apps/stem-peer/`** — Independent STEM Merit Foundation origin exposing public `list_programs` over OAW `bridge/action-bridge.html` and `/catalog.json`, plus `local-only` deep-linked draft creation (`?program_id=`).
3. **`apps/housing-peer/`** — Independent Civic Housing Stipend Board origin exposing public `list_stipends` over OAW `bridge/action-bridge.html` and `/catalog.json`, plus `local-only` deep-linked draft creation (`?stipend_id=`).
4. **`apps/hub/`** — AidBridge Hub featuring:
   - **Live Peer Catalog Retrieval:** Primary retrieval via OAW `ActionBridgeClient` hidden iframe, secondary live CORS fetch of `/catalog.json`, schema validation via `validateCatalogRecord()`, session caching, and explicit UI provenance badges (`Live OAW Bridge`, `Live Peer Catalog`, `Cached Peer Snapshot`, or `Offline Fallback Data`).
   - **Streamlined 2-Step AI Coordination:** Standard matching requests call `website_evaluate_matches` once (`max_steps: 6`), which checks vault presence, fetches live peer catalogs, prompts `<oaw-consent-gate>`, and scores locally before the LLM summarizes verified results.
   - **What-If Privacy Simulator:** Instant local GPA/income-tier re-scoring (`0 bytes sent over network`) with 5 per-criterion explainability pills per opportunity.

## Local Verification & Conformance

```bash
# 1. Sync vendored package & run full unit test suite
npm run sync:vendor && npm test

# 2. Rebuild OAW networks from HOCON sources
BUILD=../agentic-web/skills/agentify-website/scripts/build_network.mjs
node "$BUILD" apps/stem-peer/stem_grant_peer.hocon --manifest apps/stem-peer/agent-manifest.json
node "$BUILD" apps/housing-peer/housing_aid_peer.hocon --manifest apps/housing-peer/agent-manifest.json
node "$BUILD" apps/hub/aidbridge_hub.hocon --manifest apps/hub/agent-manifest.json

# 3. Run official Stage 1 conformance checker against live URLs
cd ../agentic-web
node conformance/check_site.mjs https://stem-peer.vercel.app/
node conformance/check_site.mjs https://housing-peer.vercel.app/
node conformance/check_site.mjs https://hub-zeta-virid.vercel.app/
```

## Security Scope Note

`<oaw-leak-inspector>` monitors recognized outbound `window.fetch` payloads in the active browser tab against sensitive vault values and records session audit receipts. It demonstrates auditable browser-local AI data sharing and does not claim protection against untrusted browser extensions, device compromise, or raw personal data manually pasted into external chat prompts.
