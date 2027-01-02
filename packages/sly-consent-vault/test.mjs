import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";

// Minimal DOM/WebComponent stub so OawConsentGate & OawLeakInspector evaluate cleanly in Node 22+
if (typeof globalThis.HTMLElement === "undefined") {
  globalThis.HTMLElement = class MockHTMLElement {
    attachShadow() {
      this.shadowRoot = {
        innerHTML: "",
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
      };
      return this.shadowRoot;
    }
    dispatchEvent() {}
  };
}

const { SlyConsentVault, OawLeakInspector } = await import("./index.js");

describe("SlyConsentVault privacy & precision downgrading", () => {
  let vault;

  beforeEach(() => {
    vault = new SlyConsentVault({ namespace: `test-${Math.random()}` });
    vault.setAll({
      gpa: 3.85,
      income: 42500,
      major: "CS",
      region: "NG",
      first_gen: true,
    });
  });

  it("getSchema() returns ONLY boolean presence flags and never exposes raw values", () => {
    const schema = vault.getSchema();
    const serialized = JSON.stringify(schema);

    assert.equal(schema.gpa, true);
    assert.equal(schema.income, true);
    assert.equal(schema.major, true);
    assert.equal(schema.student_name, false);

    assert.equal(serialized.includes("3.85"), false);
    assert.equal(serialized.includes("42500"), false);
    assert.equal(serialized.includes("CS"), false);
    assert.equal(serialized.includes("NG"), false);

    for (const val of Object.values(schema)) {
      assert.equal(typeof val, "boolean");
    }
  });

  it("downgrades exact income into income_tier across all brackets", () => {
    const cases = [
      [18000, "tier_1_under_30k"],
      [42500, "tier_2_30k_to_60k"],
      [75000, "tier_3_60k_to_100k"],
      [125000, "tier_4_over_100k"],
    ];

    for (const [rawIncome, expectedTier] of cases) {
      vault.setField("income", rawIncome);
      const sly = vault.getApprovedSlyData(["income", "gpa"], {
        income: "downgraded",
        gpa: "exact",
      });

      assert.equal(sly.income, undefined, "Exact income must be omitted when downgraded");
      assert.equal(sly.income_tier, expectedTier);
      assert.equal(sly.gpa, 3.85);
    }
  });

  it("getApprovedSlyData() only releases explicitly requested fields", () => {
    const partial = vault.getApprovedSlyData(["major"]);
    assert.deepEqual(partial, { major: "CS" });
    assert.equal(partial.gpa, undefined);
    assert.equal(partial.income, undefined);
  });
});

describe("OawLeakInspector outbound LLM payload auditing", () => {
  it("omits actual chat and URL parameters from receipts, retaining alerts after trace rotation", () => {
    const vault = new SlyConsentVault();
    vault.setAll({ gpa: 3.68, first_gen: true });
    const inspector = new OawLeakInspector();
    inspector.attachVault(vault);
    assert.equal(inspector.exportAuditReceipt().verdict, "NO_CHECKS");
    inspector.inspectOutboundPayload({
      channel: "LLM HTTP Request", target: "https://example.org/messages?ref=private-note",
      payloadText: "private-note 3.68", blockOnLeak: false,
    });
    const receipt = JSON.stringify(inspector.exportAuditReceipt());
    assert.doesNotMatch(receipt, /private-note|3\.68/);
    assert.equal(vault.getMaskedSnapshot().first_gen, "••••");
    for (let i = 0; i < 26; i++) {
      inspector.recordLocalSlyEvaluation({ actionName: "score", slyKeysUsed: [], peerOrigins: [] });
    }
    assert.equal(inspector.exportAuditReceipt().summary.unblocked_leaks, 1);
    inspector.clearTraces();
    assert.equal(inspector.exportAuditReceipt().summary.unblocked_leaks, 0);
  });

  it("returns approved values only to the caller, not the bubbling consent event", async () => {
    const { OawConsentGate } = await import("./index.js");
    const gate = new OawConsentGate();
    gate.vault = new SlyConsentVault();
    gate.vault.setAll({ income: 42000 });
    gate.shadowRoot.getElementById = () => ({ addEventListener() {} });
    gate.shadowRoot.querySelector = () => null;
    gate.shadowRoot.querySelectorAll = () => [{ checked: true, dataset: { field: "income" } }];
    let detail;
    gate.dispatchEvent = event => { detail = event.detail; };
    const result = gate.prompt({ requestedFields: ["income"], targetName: "Test" });
    gate._finish(true);
    assert.equal((await result).slyData.income, 42000);
    assert.deepEqual(detail.approvedFields, ["income"]);
    assert.equal(Object.hasOwn(detail, "slyData"), false);
  });

  it("passes 0-leak payloads and catches raw PII if accidentally serialized", () => {
    const vault = new SlyConsentVault({ namespace: `inspector-${Math.random()}` });
    vault.setAll({
      gpa: 3.92,
      income: 38900,
      major: "BIO",
      region: "US",
    });

    const inspector = new OawLeakInspector();
    inspector.attachVault(vault);

    // 1. Clean payload containing only boolean schema flags
    const cleanPayload = JSON.stringify({
      messages: [
        {
          role: "user",
          content: "Evaluate matches using vault schema",
          schema: vault.getSchema(),
        },
      ],
    });
    const cleanRes = inspector.inspectOutboundPayload({
      channel: "LLM HTTP Request",
      target: "https://api.otari.ai/api/v1/chat/completions",
      payloadText: cleanPayload,
    });

    assert.equal(cleanRes.clean, true);
    assert.deepEqual(cleanRes.leakedKeys, []);
    assert.equal(inspector.getStats().leaksDetected, 0);

    // 2. Leaky payload simulating accidental inclusion of raw GPA and income
    const leakyPayload = JSON.stringify({
      messages: [
        {
          role: "user",
          content: "My GPA is 3.92 and family income is 38900.",
        },
      ],
    });
    const leakRes = inspector.inspectOutboundPayload({
      channel: "LLM HTTP Request",
      target: "https://api.otari.ai/api/v1/chat/completions",
      payloadText: leakyPayload,
    });

    assert.equal(leakRes.clean, false);
    assert.ok(leakRes.leakedKeys.includes("gpa"));
    assert.ok(leakRes.leakedKeys.includes("income"));
    assert.equal(inspector.getStats().leaksDetected, 2);
  });
});
