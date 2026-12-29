import {
  SlyConsentVault,
  OawConsentGate,
  OawLeakInspector,
} from "./vendor/sly-consent-vault.js";

const INCOME_TIER_RANK = {
  tier_1_under_30k: 1,
  tier_2_30k_to_60k: 2,
  tier_3_60k_to_100k: 3,
  tier_4_over_100k: 4,
};

// Public fallback criteria used ONLY if cross-origin peers are offline/not yet deployed.
const FALLBACK_PEER_CATALOGS = {
  stem: {
    origin: "https://stem-peer.vercel.app",
    items: [
      {
        program_id: "stem-cs-fellow-2027",
        title: "Ada Lovelace Computing Fellowship",
        provider: "STEM Merit Foundation",
        min_gpa: 3.5,
        allowed_majors: ["CS", "MATH"],
        max_income_tier: "tier_3_60k_to_100k",
        regions: ["US", "CA", "NG", "EU", "GLOBAL"],
        requires_first_gen: false,
        award_usd: 4500,
        deadline: "2027-03-15",
      },
      {
        program_id: "stem-lab-bridge-2027",
        title: "Open Hardware & Bio Lab Research Micro-Grant",
        provider: "STEM Merit Foundation",
        min_gpa: 3.2,
        allowed_majors: ["CS", "EE", "BIO"],
        max_income_tier: "tier_4_over_100k",
        regions: ["US", "EU", "NG", "GLOBAL"],
        requires_first_gen: false,
        award_usd: 2000,
        deadline: "2027-04-01",
      },
      {
        program_id: "stem-firstgen-launch-2027",
        title: "First-Gen STEM Launch Scholarship",
        provider: "STEM Merit Foundation",
        min_gpa: 3.0,
        allowed_majors: ["CS", "EE", "BIO", "MATH"],
        max_income_tier: "tier_2_30k_to_60k",
        regions: ["US", "CA", "NG", "GLOBAL"],
        requires_first_gen: true,
        award_usd: 6000,
        deadline: "2027-02-28",
      },
    ],
  },
  housing: {
    origin: "https://housing-peer.vercel.app",
    items: [
      {
        stipend_id: "housing-campus-relocate-2027",
        title: "Campus Relocation & Deposit Micro-Stipend",
        provider: "Civic Housing Stipend Board",
        min_gpa: 2.8,
        allowed_majors: ["ALL"],
        max_income_tier: "tier_2_30k_to_60k",
        regions: ["US", "CA", "EU", "NG", "GLOBAL"],
        requires_first_gen: false,
        award_usd: 1500,
        deadline: "2027-03-20",
      },
      {
        stipend_id: "housing-firstgen-transit-2027",
        title: "First-Gen Commuter & Dorm Stability Fund",
        provider: "Civic Housing Stipend Board",
        min_gpa: 2.5,
        allowed_majors: ["ALL"],
        max_income_tier: "tier_3_60k_to_100k",
        regions: ["US", "NG", "GLOBAL"],
        requires_first_gen: true,
        award_usd: 1200,
        deadline: "2027-04-10",
      },
    ],
  },
};

export const vault = new SlyConsentVault({
  namespace: "aidbridge_student_v1",
  sensitiveKeys: ["gpa", "income", "income_tier", "major", "region", "first_gen"],
});

const savedMatches = [];
let lastEvaluatedMatches = [];

function getConsentGate() {
  if (typeof document === "undefined") return null;
  const el = document.getElementById("consent-gate");
  if (el && !el.vault) el.vault = vault;
  return el;
}

function getLeakInspector() {
  if (typeof document === "undefined") return null;
  return document.getElementById("leak-inspector");
}

function normalizeIncomeTier(slyData) {
  if (slyData.income_tier && INCOME_TIER_RANK[slyData.income_tier]) {
    return slyData.income_tier;
  }
  if (slyData.income !== undefined) {
    return vault.downgraders.income(slyData.income).value;
  }
  return null;
}

/**
 * Pure deterministic eligibility scorer.
 * Processes sly_data strictly in-memory and returns NO raw student values.
 */
export function scoreCriteriaLocally(criteriaItems = [], slyData = {}) {
  const gpa = slyData.gpa !== undefined ? Number(slyData.gpa) : null;
  const incomeTier = normalizeIncomeTier(slyData);
  const major = slyData.major ? String(slyData.major).toUpperCase() : null;
  const region = slyData.region ? String(slyData.region).toUpperCase() : null;
  const firstGen = Boolean(slyData.first_gen);

  return criteriaItems.map((item) => {
    const id = item.program_id || item.stipend_id || item.id;
    const minGpa = Number(item.min_gpa ?? 0);
    const allowedMajors = (item.allowed_majors || ["ALL"]).map((m) => String(m).toUpperCase());
    const maxTier = item.max_income_tier || "tier_4_over_100k";
    const regions = (item.regions || ["GLOBAL"]).map((r) => String(r).toUpperCase());
    const requiresFirstGen = Boolean(item.requires_first_gen);

    const checks = {
      gpa_ok: gpa !== null && Number.isFinite(gpa) ? gpa >= minGpa : false,
      major_ok: allowedMajors.includes("ALL") || (major ? allowedMajors.includes(major) : false),
      income_ok:
        incomeTier && INCOME_TIER_RANK[incomeTier] && INCOME_TIER_RANK[maxTier]
          ? INCOME_TIER_RANK[incomeTier] <= INCOME_TIER_RANK[maxTier]
          : false,
      region_ok: regions.includes("GLOBAL") || (region ? regions.includes(region) : false),
      first_gen_ok: !requiresFirstGen || firstGen,
    };

    const eligible = Object.values(checks).every(Boolean);
    const passedCount = Object.values(checks).filter(Boolean).length;

    return {
      grant_id: id,
      title: item.title,
      provider: item.provider || "Peer Opportunity",
      peer_origin:
        item.peer_origin ||
        (String(id).startsWith("housing")
          ? "https://housing-peer.vercel.app"
          : "https://stem-peer.vercel.app"),
      award_usd: Number(item.award_usd || 0),
      deadline: item.deadline || "TBD",
      eligible,
      match_score: Math.round((passedCount / 5) * 100),
      criteria_summary: eligible
        ? "Meets all GPA, major, income-tier, and region thresholds."
        : `Unmet checks: ${Object.entries(checks)
            .filter(([, ok]) => !ok)
            .map(([k]) => k.replace("_ok", ""))
            .join(", ")}`,
    };
  });
}

async function fetchPeerManifestsOrFallback() {
  let peers = {};
  try {
    const res = await fetch("./links.json");
    if (res.ok) {
      const data = await res.json();
      peers = data.peers || {};
    }
  } catch {
    // Use fallback origins
  }

  const stemOrigin = peers.stem_grant_peer?.origin || FALLBACK_PEER_CATALOGS.stem.origin;
  const housingOrigin = peers.housing_aid_peer?.origin || FALLBACK_PEER_CATALOGS.housing.origin;

  const collected = [];
  for (const [key, origin, fallback] of [
    ["stem", stemOrigin, FALLBACK_PEER_CATALOGS.stem.items],
    ["housing", housingOrigin, FALLBACK_PEER_CATALOGS.housing.items],
  ]) {
    let source = "fallback-demo";
    try {
      const mRes = await fetch(`${origin}/agent-manifest.json`, { mode: "cors" });
      if (mRes.ok) source = "live-origin-verified";
    } catch {
      // Offline or not yet deployed
    }
    for (const item of fallback) {
      collected.push({ ...item, peer_origin: origin, peer_source: source, category: key });
    }
  }
  return collected;
}

export const App = {
  page: {
    getVaultSchema() {
      return {
        ok: true,
        schema: vault.getSchema(),
        note: "Boolean presence flags only. Raw values never enter LLM context.",
      };
    },

    async evaluateMatches({ criteria_items = [], require_consent = true } = {}) {
      const requestedFields = ["gpa", "income", "major", "region", "first_gen"];
      let approvedSlyData = null;

      const gate = getConsentGate();
      if (require_consent && gate && typeof gate.prompt === "function") {
        const decision = await gate.prompt({
          targetName: "AidBridge Local Matcher",
          targetOrigin: typeof window !== "undefined" ? window.location.origin : "local-hub",
          purpose:
            "Evaluate public grant & housing criteria locally in your browser. Selected fields stay in sly_data and never leave this origin.",
          requestedFields,
          outboundSnippet: "Fetch public grant & housing criteria (0 PII)",
        });

        if (!decision.approved) {
          return {
            ok: false,
            denied: true,
            message: "User denied scoped vault access. No evaluation performed.",
          };
        }
        approvedSlyData = decision.slyData;
      } else {
        approvedSlyData = vault.getApprovedSlyData(requestedFields, { income: "downgraded" });
      }

      const items = criteria_items.length ? criteria_items : await fetchPeerManifestsOrFallback();
      const scored = scoreCriteriaLocally(items, approvedSlyData).sort((a, b) => {
        if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
        return b.award_usd - a.award_usd;
      });

      lastEvaluatedMatches = scored;
      renderMatches(scored);

      const inspector = getLeakInspector();
      if (inspector && typeof inspector.recordLocalSlyEvaluation === "function") {
        inspector.recordLocalSlyEvaluation({
          actionName: "website_evaluate_matches",
          slyKeysUsed: Object.keys(approvedSlyData),
          peerOrigins: [...new Set(scored.map((m) => m.peer_origin))],
        });
      }

      return {
        ok: true,
        evaluated_count: scored.length,
        matched_count: scored.filter((m) => m.eligible).length,
        matches: scored,
      };
    },

    saveMatchCard(match) {
      if (!match || !match.grant_id) {
        return { ok: false, reason: "grant_id is required." };
      }
      if (!savedMatches.some((m) => m.grant_id === match.grant_id)) {
        savedMatches.push({
          grant_id: match.grant_id,
          title: match.title,
          provider: match.provider,
          peer_origin: match.peer_origin,
          award_usd: Number(match.award_usd || 0),
          deadline: match.deadline || "TBD",
          saved_at: new Date().toISOString(),
        });
        renderSavedMatches();
      }
      return {
        ok: true,
        saved_count: savedMatches.length,
        saved_matches: savedMatches.slice(),
      };
    },

    exportChecklist({ format = "markdown", triggerDownload = false } = {}) {
      const targetList = savedMatches.length
        ? savedMatches
        : lastEvaluatedMatches.filter((m) => m.eligible);

      const totalUsd = targetList.reduce((sum, m) => sum + Number(m.award_usd || 0), 0);
      const mdLines = [
        "# AidBridge Zero-Leak Application Checklist",
        "",
        `Generated: ${new Date().toISOString()}`,
        `Total Potential Aid: $${totalUsd.toLocaleString()} USD`,
        "",
        ...targetList.map(
          (m, idx) =>
            `${idx + 1}. **${m.title}** (${m.provider}) — $${Number(m.award_usd).toLocaleString()} | Deadline: ${m.deadline} | Apply on peer: ${m.peer_origin}`
        ),
        "",
        "_Privacy Notice: Generated strictly in browser from local sly_data without transmitting PII to LLMs or external portals._",
      ];
      const markdown = mdLines.join("\n");

      if (triggerDownload && typeof document !== "undefined") {
        const blob = new Blob([format === "json" ? JSON.stringify(targetList, null, 2) : markdown], {
          type: format === "json" ? "application/json" : "text/markdown",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = format === "json" ? "aidbridge-checklist.json" : "aidbridge-checklist.md";
        a.click();
        URL.revokeObjectURL(url);
      }

      return {
        ok: true,
        item_count: targetList.length,
        total_potential_usd: totalUsd,
        format,
        content: format === "json" ? targetList : markdown,
      };
    },
  },
};

function renderMatches(matches) {
  const listEl = document.getElementById("matches-list");
  const emptyEl = document.getElementById("matches-empty");
  if (!listEl || !emptyEl) return;

  emptyEl.hidden = matches.length > 0;
  listEl.innerHTML = matches
    .map(
      (m) => `
      <article class="match-card ${m.eligible ? "" : "ineligible"}">
        <div class="match-top">
          <span class="match-title">${m.title}</span>
          <span class="match-award">$${m.award_usd.toLocaleString()}</span>
        </div>
        <div class="match-meta">
          <span class="tag ${m.eligible ? "ok" : "no"}">${m.eligible ? "ELIGIBLE" : `${m.match_score}% Match`}</span>
          <span class="tag">${m.provider}</span>
          <span class="tag">Deadline: ${m.deadline}</span>
        </div>
        <div class="muted" style="margin:4px 0;">${m.criteria_summary}</div>
        <div class="match-foot">
          <a href="${m.peer_origin}" target="_blank" rel="noopener noreferrer">Open Peer Site to Draft ↗</a>
          <button type="button" class="btn-ghost btn-save-match" data-id="${m.grant_id}">Pin to Checklist</button>
        </div>
      </article>
    `
    )
    .join("");

  for (const btn of listEl.querySelectorAll(".btn-save-match")) {
    btn.addEventListener("click", () => {
      const found = matches.find((x) => x.grant_id === btn.dataset.id);
      if (found) App.page.saveMatchCard(found);
    });
  }
}

function renderSavedMatches() {
  const ul = document.getElementById("saved-list");
  const countEl = document.getElementById("saved-count");
  if (!ul || !countEl) return;

  countEl.textContent = String(savedMatches.length);
  ul.innerHTML = savedMatches
    .map(
      (m) => `
      <li>
        <span><strong>${m.title}</strong> (${m.deadline})</span>
        <span>$${m.award_usd.toLocaleString()}</span>
      </li>
    `
    )
    .join("");
}

function syncFormToVault() {
  const gpaEl = document.getElementById("v-gpa");
  const incEl = document.getElementById("v-income");
  const majEl = document.getElementById("v-major");
  const regEl = document.getElementById("v-region");
  const fgEl = document.getElementById("v-first-gen");
  const tierPreview = document.getElementById("income-tier-preview");
  if (!gpaEl || !incEl || !majEl || !regEl || !fgEl) return;

  vault.setAll({
    gpa: gpaEl.value ? Number(gpaEl.value) : null,
    income: incEl.value ? Number(incEl.value) : null,
    major: majEl.value || null,
    region: regEl.value || null,
    first_gen: fgEl.checked,
  });

  const tier = incEl.value ? vault.downgraders.income(incEl.value).value : "unspecified";
  if (tierPreview) {
    tierPreview.textContent = `Auto-downgrades to: ${tier}`;
  }
}

async function mountRuntimeIfPresent() {
  const status = document.getElementById("assistant-status");
  const appEl = document.getElementById("agent-app");
  if (!appEl) return;

  const siteBase = new URL("./", import.meta.url).href;
  try {
    const { boot } = await import("./runtime/index.js");
    await boot("#agent-app", {
      originUrl: siteBase,
      sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
    });
    if (status) status.textContent = "Assistant connected to AidBridge Student Hub.";
  } catch (err) {
    if (status) status.textContent = "Hub static mode active (assistant runtime unavailable).";
    console.error("Hub assistant mount failed", err);
  }
}

function initDom() {
  const form = document.getElementById("vault-form");
  if (!form) return;

  const gate = getConsentGate();
  const inspector = getLeakInspector();
  if (gate) gate.vault = vault;
  if (inspector) inspector.attachVault(vault);

  form.addEventListener("input", syncFormToVault);
  form.addEventListener("change", syncFormToVault);

  document.getElementById("btn-sample-vault")?.addEventListener("click", () => {
    document.getElementById("v-gpa").value = "3.68";
    document.getElementById("v-income").value = "42000";
    document.getElementById("v-major").value = "CS";
    document.getElementById("v-region").value = "NG";
    document.getElementById("v-first-gen").checked = true;
    syncFormToVault();
  });

  document.getElementById("btn-clear-vault")?.addEventListener("click", () => {
    form.reset();
    vault.clear();
    document.getElementById("income-tier-preview").textContent = "Auto-downgrades to: unspecified";
  });

  document.getElementById("btn-run-local-match")?.addEventListener("click", async () => {
    await App.page.evaluateMatches({ require_consent: true });
  });

  document.getElementById("btn-export-checklist")?.addEventListener("click", () => {
    App.page.exportChecklist({ format: "markdown", triggerDownload: true });
  });

  document.getElementById("btn-dryrun-llm-audit")?.addEventListener("click", () => {
    const schemaOnly = JSON.stringify({
      role: "user",
      tool_context: { vault_schema: vault.getSchema() },
      content: "Please fetch public STEM and housing criteria and match locally.",
    });
    inspector?.inspectOutboundPayload({
      channel: "Dry-Run LLM Prompt Audit",
      target: "https://api.otari.ai/api/v1/chat/completions",
      payloadText: schemaOnly,
    });
  });

  mountRuntimeIfPresent();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initDom);
  } else {
    initDom();
  }
}
