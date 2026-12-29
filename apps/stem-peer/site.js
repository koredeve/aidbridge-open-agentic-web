/**
 * STEM Merit Foundation — Page Operations & OAW Runtime Mount
 * Pure deterministic data + methods shared by UI and site-actions.js.
 */

const STEM_PROGRAMS = [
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
];

const drafts = [];
let stateVersion = 1;

export const App = {
  page: {
    getStateVersion() {
      return stateVersion;
    },

    listPrograms(filters = {}) {
      const majorFilter = filters.major && filters.major !== "all" ? String(filters.major).toUpperCase() : null;
      const items = majorFilter
        ? STEM_PROGRAMS.filter((p) => p.allowed_majors.includes(majorFilter))
        : STEM_PROGRAMS.slice();

      return {
        ok: true,
        provider: "STEM Merit Foundation",
        currency: "USD",
        version: stateVersion,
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
        return { ok: false, reason: "applicant_initials must be 2 to 6 characters." };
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
    .map(
      (p) => `
      <article class="card">
        <div class="card-top">
          <h3>${p.title}</h3>
          <span class="award">$${p.award_usd.toLocaleString()}</span>
        </div>
        <p class="muted">${p.summary}</p>
        <div class="meta">
          <span class="tag">Min GPA: ${p.min_gpa}</span>
          <span class="tag">Majors: ${p.allowed_majors.join(", ")}</span>
          <span class="tag">Max Income: ${p.max_income_tier}</span>
          ${p.requires_first_gen ? `<span class="tag">First-Gen Only</span>` : ""}
          <span class="tag">Deadline: ${p.deadline}</span>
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
    <strong>Local Draft Created:</strong> <code>${draft.draft_id}</code><br/>
    Program: ${draft.program_title} ($${draft.award_usd.toLocaleString()})<br/>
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

  renderPrograms("all");
  selectEl.innerHTML = STEM_PROGRAMS.map(
    (p) => `<option value="${p.program_id}">${p.title} ($${p.award_usd.toLocaleString()})</option>`
  ).join("");

  filterEl.addEventListener("change", () => renderPrograms(filterEl.value));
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
