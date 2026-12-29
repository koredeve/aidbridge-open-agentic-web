/**
 * Civic Housing Stipend Board — Page Operations & OAW Runtime Mount
 */

const HOUSING_STIPENDS = [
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
];

const drafts = [];
let stateVersion = 1;

export const App = {
  page: {
    getStateVersion() {
      return stateVersion;
    },

    listStipends(filters = {}) {
      const regionFilter = filters.region && filters.region !== "all" ? String(filters.region).toUpperCase() : null;
      const items = regionFilter
        ? HOUSING_STIPENDS.filter(
            (s) => s.regions.includes(regionFilter) || s.regions.includes("GLOBAL")
          )
        : HOUSING_STIPENDS.slice();

      return {
        ok: true,
        provider: "Civic Housing Stipend Board",
        currency: "USD",
        version: stateVersion,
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
        return { ok: false, reason: "applicant_initials must be 2 to 6 characters." };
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
    .map(
      (s) => `
      <article class="card">
        <div class="card-top">
          <h3>${s.title}</h3>
          <span class="award">$${s.award_usd.toLocaleString()}</span>
        </div>
        <p class="muted">${s.summary}</p>
        <div class="meta">
          <span class="tag">Min GPA: ${s.min_gpa}</span>
          <span class="tag">Max Income: ${s.max_income_tier}</span>
          <span class="tag">Regions: ${s.regions.join(", ")}</span>
          ${s.requires_first_gen ? `<span class="tag">First-Gen Only</span>` : ""}
          <span class="tag">Deadline: ${s.deadline}</span>
        </div>
      </article>
    `
    )
    .join("");
}

function renderDraftResult(draft) {
  const out = document.getElementById("draft-result");
  if (!out) return;
  out.hidden = false;
  out.innerHTML = `
    <strong>Local Stipend Draft Created:</strong> <code>${draft.draft_id}</code><br/>
    Stipend: ${draft.stipend_title} ($${draft.award_usd.toLocaleString()})<br/>
    Initials: ${draft.applicant_initials} • Status: ${draft.status}
  `;
}

async function mountRuntimeIfPresent() {
  const mount = document.getElementById("assistant-root");
  if (!mount) return;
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
  const status = document.getElementById("assistant-status");
  const siteBase = new URL("./", import.meta.url).href;
  try {
    const { boot } = await import("./runtime/index.js");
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

  renderStipends("all");
  selectEl.innerHTML = HOUSING_STIPENDS.map(
    (s) => `<option value="${s.stipend_id}">${s.title} ($${s.award_usd.toLocaleString()})</option>`
  ).join("");

  filterEl.addEventListener("change", () => renderStipends(filterEl.value));
  formEl.addEventListener("submit", (e) => {
    e.preventDefault();
    const res = App.page.createDraft(
      selectEl.value,
      document.getElementById("draft-initials").value
    );
    if (!res.ok) {
      alert(res.reason);
    }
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
