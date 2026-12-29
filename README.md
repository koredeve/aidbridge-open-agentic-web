# AidBridge + `@oaw/sly-consent-vault`

> **Open Agentic Web Challenge Entry** — Privacy-preserving multi-site student grant & housing stipend matching in the browser.

## Architecture

1. **`packages/sly-consent-vault/` (`@oaw/sly-consent-vault`)** — Reusable MIT-licensed building block providing:
   - `SlyConsentVault`: browser-local `sly_data` storage with precision downgrading (`income` -> `income_tier`) and boolean-only `getSchema()`.
   - `<oaw-consent-gate>`: Shadow-DOM scoped permission diff card showing allowed vs. hidden fields before local evaluation or peer delegation.
   - `<oaw-leak-inspector>`: wraps `window.fetch` to scan outbound LLM payloads against sensitive vault tokens and prove **0 PII Leaks Verified**.
2. **`apps/stem-peer/`** — Independent STEM Merit Foundation static site (`list_programs` via `bridge`, `create_application_draft` `local-only`).
3. **`apps/housing-peer/`** — Independent Civic Housing Stipend Board static site (`list_stipends` via `bridge`, `create_stipend_draft` `local-only`).
4. **`apps/hub/`** — AidBridge Student Hub combining the Privacy Vault, Consent Gate, Leak Inspector, deterministic `website_evaluate_matches`, and cross-origin peer links.

## Quickstart (Local)

```bash
npm run sync:vendor
npm test
```
