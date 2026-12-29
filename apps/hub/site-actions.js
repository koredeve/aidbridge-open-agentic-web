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
      "Prompt the user via <oaw-consent-gate> and deterministically evaluate public grant/stipend criteria arrays fetched from peer sites against local sly_data without sending PII to the LLM.",
    effect: "read",
    availability: "local-only",
    callerOrigins: [],
    inputSchema: {
      type: "object",
      properties: {
        criteria_items: {
          type: "array",
          description:
            "Array of public grant or stipend objects retrieved from stem_grant_peer / housing_aid_peer.",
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
    async execute({ criteria_items = [] } = {}) {
      return App.page.evaluateMatches({ criteria_items, require_consent: true });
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
