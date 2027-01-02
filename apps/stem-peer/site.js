/**
 * STEM Merit Foundation — Page Operations, Deep-Link Handoff & OAW Runtime Mount
 * Pure deterministic data + methods shared by UI and site-actions.js.
 */

export const STEM_PROGRAMS = [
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
    summary: "Merit and need-aware tuition award for undergraduate computing and applied math scholars.",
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
    summary: "Covers lab kits, cloud compute credits, and open-source capstone hardware prototyping.",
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
    summary: "Dedicated tuition & mentorship award for first-generation STEM undergraduates.",
  },
  {
    program_id: "stem-climate-systems-2027",
    title: "Clean Energy & Climate Modeling Fellowship",
    provider: "STEM Merit Foundation",
    min_gpa: 3.4,
    allowed_majors: ["EE", "CS", "MATH"],
    max_income_tier: "tier_3_60k_to_100k",
    regions: ["US", "CA", "EU", "GLOBAL"],
    requires_first_gen: false,
    award_usd: 5000,
    deadline: "2027-04-18",
    summary: "Supports grid-simulation, renewable storage, and open climate modeling research teams.",
  },
  {
    program_id: "stem-biomed-catalyst-2027",
    title: "Public Health Bioengineering Catalyst Award",
    provider: "STEM Merit Foundation",
    min_gpa: 3.1,
    allowed_majors: ["BIO", "CS"],
    max_income_tier: "tier_2_30k_to_60k",
    regions: ["US", "NG", "EU", "GLOBAL"],
    requires_first_gen: false,
    award_usd: 3500,
    deadline: "2027-05-05",
    summary: "Funds low-cost diagnostic hardware, genomic informatics, and open clinical datasets.",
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
let highlightedProgramId = null;

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Pure helper to resolve a deep-linked ?program_id= parameter safely.
 */
export function resolveHandoffProgramId(search = "") {
  const params = new URLSearchParams(search);
  const candidate = params.get("program_id");
  if (!candidate) return null;
  const match = STEM_PROGRAMS.find((p) => p.program_id === candidate);
  return match ? match.program_id : null;
}

export const App = {
  page: {
    getStateVersion() {
      return stateVersion;
    },

    listPrograms(filters = {}) {
      const majorFilter =
        filters.major && filters.major !== "all" ? String(filters.major).toUpperCase() : null;
      const items = majorFilter
        ? STEM_PROGRAMS.filter((p) => p.allowed_majors.includes(majorFilter))
        : STEM_PROGRAMS.slice();

      return {
        ok: true,
        schema_version: "aidbridge-catalog/v1",
        provider: "STEM Merit Foundation",
        category: "stem",
        currency: "USD",
        version: stateVersion,
        updated_at: "2027-01-02T08:00:00Z",
        programs: items,
      };
    },

    createDraft(programId, applicantInitials) {
      const program = STEM_PROGRAMS.find((p) => p.program_id === programId);
      if (!program) {
        return { ok: false, reason: `Unknown program_id: ${programId}` };
      }
      const cleanInitials = String(applicantInitials || "").trim();
      if (cleanInitials.length < 2 || cleanInitials.length > 6) {
        return { ok: false, reason: "Applicant initials must be 2 to 6 characters." };
      }

      const draft = {
        draft_id: `STEM-DRF-${1000 + drafts.length + 1}`,
        program_id: program.program_id,
        program_title: program.title,
        award_usd: program.award_usd,
        deadline: program.deadline,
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

function renderPrograms(major = "all") {
  const listEl = document.getElementById("programs-list");
  if (!listEl) return;

  const { programs } = App.page.listPrograms({ major });
  listEl.innerHTML = programs
    .map((p) => {
      const isTarget = highlightedProgramId === p.program_id;
      return `
      <article class="card ${isTarget ? "is-handoff-target" : ""}" data-program-id="${escapeHtml(p.program_id)}">
        ${isTarget ? `<div class="handoff-kicker">Deep-Link Handoff Target · Pre-Selected for Local Draft</div>` : ""}
        <div class="card-top">
          <h3>${escapeHtml(p.title)}</h3>
          <span class="award">$${p.award_usd.toLocaleString()}</span>
        </div>
        <p class="muted">${escapeHtml(p.summary)}</p>
        <div class="meta-line">
          <span>Min GPA <strong>${p.min_gpa.toFixed(1)}</strong></span>
          <span aria-hidden="true">·</span>
          <span>Majors <strong>${escapeHtml(p.allowed_majors.join(", "))}</strong></span>
          <span aria-hidden="true">·</span>
          <span>Income <strong>≤ ${escapeHtml(INCOME_TIER_DISPLAY[p.max_income_tier] || p.max_income_tier)}</strong></span>
          ${p.requires_first_gen ? `<span aria-hidden="true">·</span><span><strong>First-Gen Only</strong></span>` : ""}
          <span aria-hidden="true">·</span>
          <span>Due <strong>${escapeHtml(p.deadline)}</strong></span>
        </div>
        <div class="card-actions">
          <span class="program-code">${escapeHtml(p.program_id)}</span>
          <button type="button" class="btn-ghost btn-select-program" data-program-id="${escapeHtml(p.program_id)}">
            ${isTarget ? "Selected for Draft" : "Select for Local Draft"}
          </button>
        </div>
      </article>
    `;
    })
    .join("");

  for (const btn of listEl.querySelectorAll(".btn-select-program")) {
    btn.addEventListener("click", () => {
      selectProgramForDraft(btn.dataset.programId, { fromCardClick: true });
    });
  }
}

function selectProgramForDraft(programId, { fromCardClick = false } = {}) {
  const selectEl = document.getElementById("draft-program-id");
  const initialsEl = document.getElementById("draft-initials");
  const filterEl = document.getElementById("major-filter");
  if (!selectEl || !programId) return;

  highlightedProgramId = programId;
  selectEl.value = programId;
  renderPrograms(filterEl ? filterEl.value : "all");

  if (fromCardClick) {
    initialsEl?.focus();
  }
}

function renderHandoffBanner(programId) {
  const banner = document.getElementById("handoff-banner");
  if (!banner) return;
  const program = STEM_PROGRAMS.find((p) => p.program_id === programId);
  if (!program) {
    banner.hidden = true;
    return;
  }
  banner.hidden = false;
  banner.innerHTML = `
    <strong>Cross-Origin Handoff Verified (0 PII Transmitted)</strong>
    <p>
      Pre-selected <strong>${escapeHtml(program.title)}</strong> (<code>${escapeHtml(program.program_id)}</code>)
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
    <strong>Local Draft Created:</strong> <code>${escapeHtml(draft.draft_id)}</code><br/>
    Program: ${escapeHtml(draft.program_title)} ($${draft.award_usd.toLocaleString()})<br/>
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
    if (status) status.textContent = "Assistant connected to STEM Merit Foundation.";
  } catch (err) {
    if (status) status.textContent = "Peer static mode active (assistant runtime unavailable).";
    console.error("STEM peer assistant mount failed", err);
  }
}

function initDom() {
  const filterEl = document.getElementById("major-filter");
  const selectEl = document.getElementById("draft-program-id");
  const formEl = document.getElementById("draft-form");
  if (!filterEl || !selectEl || !formEl) return;

  // Synchronously hydrate catalog options, deep-link handoff banner, and grant cards
  selectEl.innerHTML = STEM_PROGRAMS.map(
    (p) =>
      `<option value="${escapeHtml(p.program_id)}">${escapeHtml(p.title)} ($${p.award_usd.toLocaleString()})</option>`
  ).join("");

  const handoffId = resolveHandoffProgramId(window.location.search);
  if (handoffId) {
    highlightedProgramId = handoffId;
    selectEl.value = handoffId;
    renderHandoffBanner(handoffId);
  }

  renderPrograms("all");

  filterEl.addEventListener("change", () => renderPrograms(filterEl.value));
  selectEl.addEventListener("change", () => {
    highlightedProgramId = selectEl.value;
    renderPrograms(filterEl.value);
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
