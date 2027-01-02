import { App } from "./site.js";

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
      "Check vault field presence, retrieve live validated public grant/stipend catalogs from independent peer origins (OAW ActionBridge / CORS catalog.json), prompt the user via <oaw-consent-gate>, and deterministically score eligibility locally against sly_data in a single coordinated step.",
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
        criteria_items: {
          type: "array",
          description:
            "Optional pre-fetched public grant or stipend records. Omit to retrieve live catalogs directly from stem_grant_peer and housing_aid_peer.",
          items: {
            type: "object",
            properties: {
              program_id: { type: "string" },
              stipend_id: { type: "string" },
              id: { type: "string" },
              title: { type: "string" },
              provider: { type: "string" },
              peer_origin: { type: "string" },
              min_gpa: { type: "number" },
              allowed_majors: { type: "array", items: { type: "string" } },
              max_income_tier: { type: "string" },
              regions: { type: "array", items: { type: "string" } },
              requires_first_gen: { type: "boolean" },
              award_usd: { type: "number" },
              deadline: { type: "string" },
            },
            additionalProperties: false,
          },
        },
      },
      additionalProperties: false,
    },
    async execute({ criteria_items = [], category = "all" } = {}) {
      return App.page.evaluateMatches({ criteria_items, category, require_consent: true });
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
        title: { type: "string" },
        provider: { type: "string" },
        peer_origin: { type: "string" },
        award_usd: { type: "number" },
        deadline: { type: "string" },
      },
      required: ["grant_id", "title", "provider", "award_usd"],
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
