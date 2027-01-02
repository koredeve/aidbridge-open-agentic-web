/**
 * Civic Housing Stipend Board — Page Operations, Deep-Link Handoff & OAW Runtime Mount
 */

export const HOUSING_STIPENDS = [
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
    summary: "One-time security deposit and moving allowance for incoming or transferring university students.",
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
    summary: "Supports campus meal-plan gaps, transit passes, and emergency winter/semester housing.",
  },
  {
    stipend_id: "housing-global-fellow-2027",
    title: "Visiting Researcher Housing Voucher",
    provider: "Civic Housing Stipend Board",
    min_gpa: 3.3,
    allowed_majors: ["CS", "EE", "BIO", "MATH"],
    max_income_tier: "tier_3_60k_to_100k",
    regions: ["EU", "CA", "NG", "GLOBAL"],
    requires_first_gen: false,
    award_usd: 2200,
    deadline: "2027-05-01",
    summary: "Subsidizes short-term housing for students completing cross-border or off-campus research terms.",
  },
  {
    stipend_id: "housing-emergency-micro-2027",
    title: "Rapid Semester Lease & Utility Relief Grant",
    provider: "Civic Housing Stipend Board",
    min_gpa: 2.6,
    allowed_majors: ["ALL"],
    max_income_tier: "tier_1_under_30k",
    regions: ["US", "CA", "NG", "EU", "GLOBAL"],
    requires_first_gen: false,
    award_usd: 1800,
    deadline: "2027-03-28",
    summary: "Immediate rent-gap and utility stabilization micro-grant for lower-income undergraduates.",
  },
  {
    stipend_id: "housing-summer-co-op-2027",
    title: "Summer Lab & Co-Op Sublease Stipend",
    provider: "Civic Housing Stipend Board",
    min_gpa: 3.2,
    allowed_majors: ["CS", "EE", "BIO", "MATH"],
    max_income_tier: "tier_3_60k_to_100k",
    regions: ["US", "CA", "EU", "GLOBAL"],
    requires_first_gen: false,
    award_usd: 2500,
    deadline: "2027-04-25",
    summary: "Offsets temporary city sublease costs for students completing civic-tech or research summer terms.",
  },
];

const INCOME_TIER_DISPLAY = {
  tier_1_under_30k: "Tier 1 (<$30k)",
  tier_2_30k_to_60k: "Tier 2 ($30k–$60k)",
  tier_3_60k_to_100k: "Tier 3 ($60k–$100k)",
  tier_4_over_100k: "Tier 4 ($100k+)",
};

const drafts = [];
let stateVersion = 1;
let highlightedStipendId = null;

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Pure helper to resolve a deep-linked ?stipend_id= parameter safely.
 */
export function resolveHandoffStipendId(search = "") {
  const params = new URLSearchParams(search);
  const candidate = params.get("stipend_id");
  if (!candidate) return null;
  const match = HOUSING_STIPENDS.find((s) => s.stipend_id === candidate);
  return match ? match.stipend_id : null;
}

export const App = {
  page: {
    getStateVersion() {
      return stateVersion;
    },

    listStipends(filters = {}) {
      const regionFilter =
        filters.region && filters.region !== "all" ? String(filters.region).toUpperCase() : null;
      const items = regionFilter
        ? HOUSING_STIPENDS.filter(
            (s) => s.regions.includes(regionFilter) || s.regions.includes("GLOBAL")
          )
        : HOUSING_STIPENDS.slice();

      return {
        ok: true,
        schema_version: "aidbridge-catalog/v1",
        provider: "Civic Housing Stipend Board",
        category: "housing",
        currency: "USD",
        version: stateVersion,
        updated_at: "2027-01-02T08:00:00Z",
        stipends: items,
      };
    },

    createDraft(stipendId, applicantInitials) {
      const stipend = HOUSING_STIPENDS.find((s) => s.stipend_id === stipendId);
      if (!stipend) {
        return { ok: false, reason: `Unknown stipend_id: ${stipendId}` };
      }
      const cleanInitials = String(applicantInitials || "").trim();
      if (cleanInitials.length < 2 || cleanInitials.length > 6) {
        return { ok: false, reason: "Applicant initials must be 2 to 6 characters." };
      }

      const draft = {
        draft_id: `HSG-DRF-${2000 + drafts.length + 1}`,
        stipend_id: stipend.stipend_id,
        stipend_title: stipend.title,
        award_usd: stipend.award_usd,
        deadline: stipend.deadline,
        applicant_initials: cleanInitials.toUpperCase(),
        created_at: new Date().toISOString(),
        status: "draft_saved_locally",
      };
      drafts.push(draft);
      stateVersion += 1;
      renderDraftResult(draft);
      return { ok: true, draft };
    },
  },
};

function renderStipends(region = "all") {
  const listEl = document.getElementById("stipends-list");
  if (!listEl) return;

  const { stipends } = App.page.listStipends({ region });
  listEl.innerHTML = stipends
    .map((s) => {
      const isTarget = highlightedStipendId === s.stipend_id;
      return `
      <article class="card ${isTarget ? "is-handoff-target" : ""}" data-stipend-id="${escapeHtml(s.stipend_id)}">
        ${isTarget ? `<div class="handoff-kicker">Deep-Link Handoff Target · Pre-Selected for Local Draft</div>` : ""}
        <div class="card-top">
          <h3>${escapeHtml(s.title)}</h3>
          <span class="award">$${s.award_usd.toLocaleString()}</span>
        </div>
        <p class="muted">${escapeHtml(s.summary)}</p>
        <div class="meta-line">
          <span>Min GPA <strong>${s.min_gpa.toFixed(1)}</strong></span>
          <span aria-hidden="true">·</span>
          <span>Income <strong>≤ ${escapeHtml(INCOME_TIER_DISPLAY[s.max_income_tier] || s.max_income_tier)}</strong></span>
          <span aria-hidden="true">·</span>
          <span>Regions <strong>${escapeHtml(s.regions.join(", "))}</strong></span>
          ${s.requires_first_gen ? `<span aria-hidden="true">·</span><span><strong>First-Gen Only</strong></span>` : ""}
          <span aria-hidden="true">·</span>
          <span>Due <strong>${escapeHtml(s.deadline)}</strong></span>
        </div>
        <div class="card-actions">
          <span class="program-code">${escapeHtml(s.stipend_id)}</span>
          <button type="button" class="btn-ghost btn-select-stipend" data-stipend-id="${escapeHtml(s.stipend_id)}">
            ${isTarget ? "Selected for Draft" : "Select for Local Draft"}
          </button>
        </div>
      </article>
    `;
    })
    .join("");

  for (const btn of listEl.querySelectorAll(".btn-select-stipend")) {
    btn.addEventListener("click", () => {
      selectStipendForDraft(btn.dataset.stipendId, { fromCardClick: true });
    });
  }
}

function selectStipendForDraft(stipendId, { fromCardClick = false } = {}) {
  const selectEl = document.getElementById("draft-stipend-id");
  const initialsEl = document.getElementById("draft-initials");
  const filterEl = document.getElementById("region-filter");
  if (!selectEl || !stipendId) return;

  highlightedStipendId = stipendId;
  selectEl.value = stipendId;
  renderStipends(filterEl ? filterEl.value : "all");

  if (fromCardClick) {
    initialsEl?.focus();
  }
}

function renderHandoffBanner(stipendId) {
  const banner = document.getElementById("handoff-banner");
  if (!banner) return;
  const stipend = HOUSING_STIPENDS.find((s) => s.stipend_id === stipendId);
  if (!stipend) {
    banner.hidden = true;
    return;
  }
  banner.hidden = false;
  banner.innerHTML = `
    <strong>Cross-Origin Handoff Verified (0 PII Transmitted)</strong>
    <p>
      Pre-selected <strong>${escapeHtml(stipend.title)}</strong> (<code>${escapeHtml(stipend.stipend_id)}</code>)
      from your AidBridge Hub match. Enter only 2–6 character initials below to create a local origin draft.
    </p>
  `;
}

function renderDraftResult(draft) {
  const out = document.getElementById("draft-result");
  if (!out) return;
  out.hidden = false;
  out.className = "draft-result is-success";
  out.innerHTML = `
    <strong>Local Stipend Draft Created:</strong> <code>${escapeHtml(draft.draft_id)}</code><br/>
    Stipend: ${escapeHtml(draft.stipend_title)} ($${draft.award_usd.toLocaleString()})<br/>
    Initials: ${escapeHtml(draft.applicant_initials)} · Status: ${escapeHtml(draft.status)}
  `;
}

function renderDraftError(message) {
  const out = document.getElementById("draft-result");
  if (!out) return;
  out.hidden = false;
  out.className = "draft-result is-error";
  out.innerHTML = `<strong>Validation Error:</strong> ${escapeHtml(message)}`;
}

async function loadRuntimeBoot(siteBase) {
  const baseUrl = new URL("runtime/index.js", siteBase).href;
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const targetUrl = attempt === 0 ? baseUrl : `${baseUrl}?retry=${attempt}&t=${Date.now()}`;
      return await import(targetUrl);
    } catch (err) {
      lastErr = err;
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

async function mountRuntimeIfPresent() {
  const mount = document.getElementById("assistant-root");
  if (!mount) return;
  if (!mount.querySelector("#agent-app")) {
    mount.innerHTML = `
      <p id="assistant-status" role="status" class="muted">Connecting assistant…</p>
      <div id="agent-app">
        <div data-ns-slot="header"></div>
        <div class="assistant-panels">
          <div data-ns-slot="chat"></div>
          <div data-ns-slot="agents"></div>
        </div>
        <div data-ns-slot="settings"></div>
      </div>
    `;
  }
  const status = document.getElementById("assistant-status");
  const siteBase = new URL("./", import.meta.url).href;
  try {
    const { boot } = await loadRuntimeBoot(siteBase);
    await boot("#agent-app", {
      originUrl: siteBase,
      sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
    });
    if (status) status.textContent = "Assistant connected to Civic Housing Stipend Board.";
  } catch (err) {
    if (status) status.textContent = "Peer static mode active (assistant runtime unavailable).";
    console.error("Housing peer assistant mount failed", err);
  }
}

function initDom() {
  const filterEl = document.getElementById("region-filter");
  const selectEl = document.getElementById("draft-stipend-id");
  const formEl = document.getElementById("stipend-form");
  if (!filterEl || !selectEl || !formEl) return;

  // Synchronously hydrate catalog options, deep-link handoff banner, and stipend cards
  selectEl.innerHTML = HOUSING_STIPENDS.map(
    (s) =>
      `<option value="${escapeHtml(s.stipend_id)}">${escapeHtml(s.title)} ($${s.award_usd.toLocaleString()})</option>`
  ).join("");

  const handoffId = resolveHandoffStipendId(window.location.search);
  if (handoffId) {
    highlightedStipendId = handoffId;
    selectEl.value = handoffId;
    renderHandoffBanner(handoffId);
  }

  renderStipends("all");

  filterEl.addEventListener("change", () => renderStipends(filterEl.value));
  selectEl.addEventListener("change", () => {
    highlightedStipendId = selectEl.value;
    renderStipends(filterEl.value);
  });

  formEl.addEventListener("submit", (e) => {
    e.preventDefault();
    const res = App.page.createDraft(
      selectEl.value,
      document.getElementById("draft-initials").value
    );
    if (!res.ok) {
      renderDraftError(res.reason);
    }
  });

  // Boot OAW assistant asynchronously after synchronous first paint
  const startRuntime = () => {
    void mountRuntimeIfPresent();
  };
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => setTimeout(startRuntime, 0));
  } else {
    setTimeout(startRuntime, 0);
  }
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initDom);
  } else {
    initDom();
  }
}
