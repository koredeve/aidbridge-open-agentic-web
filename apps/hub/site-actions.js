import { App } from "./site.js";

// Only assistant-initiated lookups need anchoring. The workspace above the chat
// changes height during consent, peer discovery and insertion of the result cards.
async function matchFromChat(category) {
  const run = () => App.page.evaluateMatches({ category, viaAssistant: true });
  if (typeof document === "undefined") return run();
  const workspace = document.getElementById("match-workspace");
  const chat = document.querySelector('#agent-app [data-ns-slot="chat"]');
  if (!workspace || !chat) return run();

  let position = chat.getBoundingClientRect();
  const remember = () => { position = chat.getBoundingClientRect(); };
  const restore = () => {
    // Respect scrolling away, and compensate only for movement the browser's
    // native scroll anchoring hasn't already handled.
    if (position.bottom <= 0 || position.top >= window.innerHeight) return;
    const delta = chat.getBoundingClientRect().top - position.top;
    if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: "instant" });
  };
  const observer = new MutationObserver(restore);
  observer.observe(workspace, { childList: true, subtree: true });
  window.addEventListener("scroll", remember, { passive: true });
  try {
    return await run();
  } finally {
    observer.disconnect();
    window.removeEventListener("scroll", remember);
    restore(); // Include any mutations still queued at disconnect.
  }
}

export function registerActions(actions) {
  actions.register({
    name: "get_vault_schema",
    description:
      "Check which student profile fields are populated in the local browser privacy vault. Returns ONLY boolean flags (never private values).",
    effect: "read",
    availability: "local-only",
    callerOrigins: [],
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    async execute() {
      return App.page.getVaultSchema();
    },
  });

  actions.register({
    name: "evaluate_matches",
    description:
      "Request consent, then retrieve the selected public catalogs and score eligibility locally. Returns counts, totals and match details.",
    effect: "read",
    availability: "local-only",
    callerOrigins: [],
    inputSchema: {
      type: "object",
      properties: {
        category: {
          type: "string",
          enum: ["all", "stem", "housing"],
          default: "all",
          description: "Filter live peer retrieval to all peers, stem grants only, or housing stipends only.",
        },
      },
      additionalProperties: false,
    },
    async execute({ category = "all" } = {}) {
      return matchFromChat(category);
    },
  });

  actions.register({
    name: "save_match_card",
    description:
      "Pin a verified grant or housing stipend match onto the student's Hub Application Checklist.",
    effect: "write",
    availability: "local-only",
    callerOrigins: [],
    inputSchema: {
      type: "object",
      properties: {
        grant_id: { type: "string" },
      },
      required: ["grant_id"],
      additionalProperties: false,
    },
    async execute(args) {
      return App.page.saveMatchCard(args);
    },
  });

  actions.register({
    name: "export_checklist",
    description:
      "Generate a Markdown or JSON application checklist from pinned or eligible matches.",
    effect: "read",
    availability: "local-only",
    callerOrigins: [],
    inputSchema: {
      type: "object",
      properties: {
        format: {
          type: "string",
          enum: ["markdown", "json"],
          default: "markdown",
        },
      },
      additionalProperties: false,
    },
    async execute({ format = "markdown" } = {}) {
      return App.page.exportChecklist({ format, triggerDownload: false });
    },
  });
}
