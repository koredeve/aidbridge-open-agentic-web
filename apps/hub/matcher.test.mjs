import { describe, it } from "node:test";
import assert from "node:assert/strict";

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

const { SlyConsentVault, OawLeakInspector } = await import(
  "../../packages/sly-consent-vault/index.js"
);
const {
  FALLBACK_PEER_CATALOGS,
  buildNonPiiPeerQuery,
  buildPeerDeepLink,
  validateCatalogRecord,
  scoreCriteriaLocally,
} = await import("./matcher.js");
const { STEM_PROGRAMS, resolveHandoffProgramId } = await import("../stem-peer/site.js");
const { HOUSING_STIPENDS, resolveHandoffStipendId } = await import("../housing-peer/site.js");

describe("Expanded Peer Catalogs & Cross-Origin Deep-Link Handoff", () => {
  it("exposes 5 STEM programs and 5 Housing stipends in sync with Hub fallback catalog", () => {
    assert.equal(STEM_PROGRAMS.length, 5);
    assert.equal(HOUSING_STIPENDS.length, 5);
    assert.equal(FALLBACK_PEER_CATALOGS.stem.items.length, 5);
    assert.equal(FALLBACK_PEER_CATALOGS.housing.items.length, 5);

    assert.deepEqual(
      STEM_PROGRAMS.map((p) => p.program_id),
      FALLBACK_PEER_CATALOGS.stem.items.map((p) => p.program_id)
    );
    assert.deepEqual(
      HOUSING_STIPENDS.map((s) => s.stipend_id),
      FALLBACK_PEER_CATALOGS.housing.items.map((s) => s.stipend_id)
    );
  });

  it("builds ?program_id= and ?stipend_id= deep-link URLs with zero PII", () => {
    const stemUrl = buildPeerDeepLink("https://stem-peer.vercel.app", STEM_PROGRAMS[2]);
    const housingUrl = buildPeerDeepLink("https://housing-peer.vercel.app", HOUSING_STIPENDS[3]);

    assert.equal(stemUrl, "https://stem-peer.vercel.app/?program_id=stem-firstgen-launch-2027");
    assert.equal(
      housingUrl,
      "https://housing-peer.vercel.app/?stipend_id=housing-emergency-micro-2027"
    );

    assert.equal(resolveHandoffProgramId("?program_id=stem-firstgen-launch-2027"), "stem-firstgen-launch-2027");
    assert.equal(resolveHandoffProgramId("?program_id=unknown-id"), null);
    assert.equal(
      resolveHandoffStipendId("?stipend_id=housing-emergency-micro-2027"),
      "housing-emergency-micro-2027"
    );
    assert.equal(resolveHandoffStipendId("?stipend_id=unknown-id"), null);
  });

  it("keeps outbound peer criteria query strictly under 140 chars", () => {
    const q = buildNonPiiPeerQuery();
    assert.ok(q.length > 10 && q.length < 140);
  });
});

describe("Deterministic Scorer & Per-Criterion Explainability", () => {
  it("returns 5 per-criterion pills and updates eligibility deterministically for What-If values", () => {
    const allItems = [
      ...FALLBACK_PEER_CATALOGS.stem.items.map((i) => ({ ...i, category: "stem" })),
      ...FALLBACK_PEER_CATALOGS.housing.items.map((i) => ({ ...i, category: "housing" })),
    ];

    const strongProfile = scoreCriteriaLocally(allItems, {
      gpa: 3.68,
      income_tier: "tier_2_30k_to_60k",
      major: "CS",
      region: "NG",
      first_gen: true,
    });

    assert.equal(strongProfile.length, 10);
    for (const card of strongProfile) {
      assert.equal(card.criterion_pills.length, 5);
      assert.deepEqual(
        card.criterion_pills.map((p) => p.label),
        ["GPA", "Major", "Income Tier", "Region", "First-Gen"]
      );
      assert.ok(card.deep_link_url.includes("?program_id=") || card.deep_link_url.includes("?stipend_id="));
    }

    const eligibleStrong = strongProfile.filter((c) => c.eligible).length;
    assert.equal(eligibleStrong, 9, "All except Tier-1-only relief grant should qualify at $42k/3.68 GPA");

    // What-If: drop GPA to 3.10 and raise income to Tier 3 ($85k)
    const whatIfProfile = scoreCriteriaLocally(allItems, {
      gpa: 3.1,
      income_tier: "tier_3_60k_to_100k",
      major: "CS",
      region: "NG",
      first_gen: true,
    });
    const eligibleWhatIf = whatIfProfile.filter((c) => c.eligible).length;
    assert.ok(eligibleWhatIf < eligibleStrong, "Lowering GPA and raising income tier must reduce eligible count");

    // Masked consent-gate gpa_band (band_3.3_to_3.69 -> conservative lower bound 3.3)
    const maskedBandProfile = scoreCriteriaLocally(allItems, {
      gpa_band: "band_3.3_to_3.69",
      income_tier: "tier_2_30k_to_60k",
      major: "CS",
      region: "NG",
      first_gen: true,
    });
    assert.equal(
      maskedBandProfile.filter((c) => c.eligible).length,
      7,
      "Masked gpa_band 3.3–3.69 should deterministically qualify all programs with min_gpa <= 3.3"
    );
  });
});

describe("OawLeakInspector Attack Defense & Sanitized Audit Receipt", () => {
  it("catches & blocks simulated prompt-injection leak attack and exports zero-PII audit receipt", () => {
    const vault = new SlyConsentVault({ namespace: `defense-${Math.random()}` });
    vault.setAll({
      gpa: 3.87,
      income: 41250,
      major: "CS",
      region: "NG",
      first_gen: true,
    });

    const inspector = new OawLeakInspector();
    inspector.blockOnLeak = true;
    inspector.attachVault(vault);

    const attack = inspector.simulateLeakAttack();
    assert.equal(attack.clean, false);
    assert.equal(attack.blocked, true);
    assert.equal(attack.bytesTransmitted, 0);
    assert.ok(attack.leakedKeys.includes("gpa"));
    assert.ok(attack.leakedKeys.includes("income"));
    assert.equal(inspector.getStats().blockedAttempts, 1);

    const receipt = inspector.exportAuditReceipt();
    const serialized = JSON.stringify(receipt);

    assert.equal(receipt.protocol, "oaw-privacy-audit-receipt/v1");
    assert.equal(receipt.verdict, "PASS_ZERO_UNBLOCKED_LEAKS");
    assert.equal(receipt.summary.blocked_attempts, 1);
    assert.equal(receipt.summary.unblocked_leaks, 0);
    assert.equal(serialized.includes("3.87"), false, "Receipt must never contain raw GPA");
    assert.equal(serialized.includes("41250"), false, "Receipt must never contain raw income");
    assert.ok(serialized.includes("[REDACTED:gpa]"));
    assert.ok(serialized.includes("[REDACTED:income]"));
  });
});

describe("Assistant match navigation", () => {
  it("compensates for result growth only while the chat is visible", async (t) => {
    const { App } = await import("./site.js");
    const { registerActions } = await import("./site-actions.js");
    const actions = {};
    registerActions({ register: (action) => { actions[action.name] = action; } });

    let top = 120;
    const chat = { getBoundingClientRect: () => ({ top, bottom: top + 400 }) };
    const workspace = {};
    const scrolls = [];
    let onMutation;
    t.after(() => {
      delete globalThis.window;
      delete globalThis.document;
      delete globalThis.MutationObserver;
    });
    globalThis.document = { getElementById: () => workspace, querySelector: () => chat };
    globalThis.window = Object.assign(new EventTarget(), {
      innerHeight: 800,
      scrollBy(options) { scrolls.push(options); top -= options.top; },
    });
    globalThis.MutationObserver = class {
      constructor(callback) { onMutation = callback; }
      observe(target) { assert.equal(target, workspace); }
      disconnect() { onMutation = null; }
    };
    t.mock.method(App.page, "evaluateMatches", async (args) => {
      assert.deepEqual(args, { category: "stem", viaAssistant: true });
      onMutation(); // Native anchoring already held the chat in place.
      top += 2493;
      onMutation();
      assert.equal(top, 120);
      top = 950; // The user scrolls back to the profile before the next update.
      window.dispatchEvent(new Event("scroll"));
      top += 80;
      onMutation();
      return { ok: true };
    });
    assert.deepEqual(await actions.evaluate_matches.execute({ category: "stem" }), { ok: true });
    assert.deepEqual(scrolls, [{ top: 2493, behavior: "instant" }]);
    assert.equal(onMutation, null);
  });
});

describe("Live Peer Catalog Validation & Provenance Tracking", () => {
  it("validateCatalogRecord() accepts valid STEM/Housing items and rejects malformed records", () => {
    const validStem = validateCatalogRecord(FALLBACK_PEER_CATALOGS.stem.items[0], "stem");
    assert.equal(validStem.valid, true);
    assert.equal(validStem.record.category, "stem");

    const validHousing = validateCatalogRecord(FALLBACK_PEER_CATALOGS.housing.items[0], "housing");
    assert.equal(validHousing.valid, true);
    assert.equal(validHousing.record.category, "housing");

    const bad = validateCatalogRecord(
      {
        program_id: "bad-item",
        title: "Invalid Grant",
        provider: "Test",
        min_gpa: 5.2,
        allowed_majors: [],
        max_income_tier: "unknown_tier",
        regions: ["US"],
        requires_first_gen: "yes",
        award_usd: -100,
        deadline: "03/15/2027",
      },
      "stem"
    );
    assert.equal(bad.valid, false);
    assert.ok(bad.errors.length >= 5);
  });

  it("rejects invalid dates, missing thresholds, and boolean awards", () => {
    const item = FALLBACK_PEER_CATALOGS.stem.items[0];
    for (const patch of [{ deadline: "2027-02-29" }, { min_gpa: null }, { award_usd: true }]) {
      assert.equal(validateCatalogRecord({ ...item, ...patch }).valid, false);
    }
  });

  it("does not assume a student below 3.0 meets a 2.5 GPA cutoff", () => {
    const [card] = scoreCriteriaLocally([{ min_gpa: 2.5 }], { gpa_band: "band_under_3.0" });
    assert.equal(card.checks.gpa_ok, false);
  });

  it("scoreCriteriaLocally() preserves live-cors-json provenance and updated award amounts", () => {
    const updatedItem = {
      ...FALLBACK_PEER_CATALOGS.stem.items[0],
      award_usd: 9999,
      peer_source: "live-cors-json",
      catalog_updated_at: "2027-01-02T08:00:00Z",
      fetched_at: "2027-01-02T08:01:00Z",
    };
    const [scored] = scoreCriteriaLocally([updatedItem], {
      gpa: 3.68,
      income_tier: "tier_2_30k_to_60k",
      major: "CS",
      region: "NG",
      first_gen: true,
    });
    assert.equal(scored.award_usd, 9999);
    assert.equal(scored.peer_source, "live-cors-json");
    assert.equal(scored.catalog_updated_at, "2027-01-02T08:00:00Z");
    assert.equal(scored.fetched_at, "2027-01-02T08:01:00Z");
  });
});
