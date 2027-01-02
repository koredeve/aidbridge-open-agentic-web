# `@oaw/sly-consent-vault`

Zero-dependency ES module and Web Components package for **Open Agentic Web (OAW)** sites that need **browser-local `sly_data` storage, precision downgrading, explicit scoped consent, and auditable outbound AI data sharing**.

Built as part of **AidBridge** for the Open Agentic Web Challenge, MIT-licensed for reuse in any OAW project.

## Components

| Export | Purpose |
| --- | --- |
| `SlyConsentVault` | Session-memory vault storing sensitive keys locally, exposing boolean-only `getSchema()` flags to LLMs, and applying precision downgraders (e.g., exact income → `income_tier`, exact GPA → `gpa_band`). |
| `<oaw-consent-gate>` | Shadow-DOM modal permission prompt showing requested vs. hidden fields, per-field precision selectors (`Masked` vs. `Exact local eval only`), and the exact `<140`-char non-PII outbound peer snippet. |
| `<oaw-leak-inspector>` | Shadow-DOM audit panel that wraps `window.fetch` in the current tab to inspect recognized outbound model fetch payloads against sensitive vault values, supports `block-on-leak`, simulates prompt-injection exfiltration attempts, and exports redacted JSON audit receipts (`oaw-privacy-audit-receipt/v1`). |

## Quickstart (Static Site / Vendored ESM)

Copy `index.js` into your static site (for example `./vendor/sly-consent-vault.js`) so no build step is required:

```html
<oaw-consent-gate id="consent-gate"></oaw-consent-gate>
<oaw-leak-inspector id="leak-inspector" block-on-leak></oaw-leak-inspector>

<script type="module">
  import { SlyConsentVault } from "./vendor/sly-consent-vault.js";

  const vault = new SlyConsentVault({
    namespace: "my_oaw_site_v1",
    sensitiveKeys: ["gpa", "income", "income_tier", "major", "region", "first_gen"],
  });

  // 1. Keep raw user inputs strictly in browser memory
  vault.setAll({ gpa: 3.68, income: 42000, major: "CS", region: "NG", first_gen: true });

  // 2. Expose ONLY boolean presence flags to LLM tools
  console.log(vault.getSchema());
  // -> { gpa: true, income: true, major: true, region: true, first_gen: true, student_name: false }

  // 3. Attach UI components
  const gate = document.getElementById("consent-gate");
  const inspector = document.getElementById("leak-inspector");
  gate.vault = vault;
  inspector.attachVault(vault);

  // 4. Request scoped approval before local deterministic evaluation
  const decision = await gate.prompt({
    targetName: "Local Eligibility Matcher",
    targetOrigin: window.location.origin,
    purpose: "Score public peer criteria locally inside your browser.",
    requestedFields: ["gpa", "income", "major", "region", "first_gen"],
    outboundSnippet: "Fetch public criteria JSON (0 PII)",
  });

  if (decision.approved) {
    // decision.slyData holds downgraded tiers/bands or exact local values per user choice
    console.log("Approved keys:", Object.keys(decision.slyData));
  }
</script>
```

## Security Model & Scope Boundaries

Be accurate when describing what this package guarantees:

- **What it enforces:**
  - `getSchema()` returns booleans only, keeping raw values out of agent-facing schema checks.
  - `<oaw-consent-gate>` gates access to `getApprovedSlyData()` behind explicit per-field user consent and optional precision downgrading.
  - `<oaw-leak-inspector>` monitors recognized outbound `window.fetch` payloads in **this browser tab** against sensitive vault values, redacts values in exported receipts, and can block matching requests when `block-on-leak` is enabled.
  - Actual model request text is not retained in the inspector. Receipts include the most recent 25 traces and counters since the last reset, including simulations.
- **What it does NOT guarantee:**
  - The inspector checks literal tokens (generally three or more characters) in supported payloads, not inferred information, every encoding, every transport or another frame. Derived results can reveal information about eligibility. The vault uses tab-scoped sessionStorage when available, not encrypted storage; same-origin scripts must be trusted.
  - It is **not** a defense against malicious browser extensions, compromised OS/device environments, or raw PII that a user voluntarily types directly into a third-party chat box outside the vault.
  - For that reason, describe integrations as **browser-local evaluation with explicit consent and auditable AI data sharing**, not as an absolute "zero-leak guarantee."

## Adapting to Other Sectors

- **University Financial Aid:** `gpa`, `income`, `enrollment_status`, `residency`
- **Municipal Housing & Transit Benefits:** `household_size`, `income`, `postal_code`, `disability_status`
- **NGO & Humanitarian Relief Pre-Screening:** `region`, `household_size`, `displacement_status`, `priority_tier`

Pass your custom `sensitiveKeys` and `downgraders` map when constructing `new SlyConsentVault({ namespace, sensitiveKeys, downgraders })`.

## Testing

```bash
node --test ./test.mjs
```
