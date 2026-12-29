import { App } from "./site.js";

export function registerActions(actions) {
  actions.register({
    name: "list_stipends",
    description:
      "Return public Civic Housing Stipend Board programs and deterministic eligibility criteria (min_gpa, allowed_majors, max_income_tier, regions, requires_first_gen, award_usd, deadline).",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: {
      type: "object",
      properties: {
        region: {
          type: "string",
          description: "Optional region code filter such as US, CA, NG, EU, GLOBAL, or all.",
        },
      },
      additionalProperties: false,
    },
    async execute(args = {}) {
      return App.page.listStipends(args);
    },
  });

  actions.register({
    name: "create_stipend_draft",
    description:
      "Create a local housing stipend draft token on the Civic Housing Stipend Board page.",
    effect: "write",
    availability: "local-only",
    callerOrigins: [],
    inputSchema: {
      type: "object",
      properties: {
        stipend_id: { type: "string", description: "Target housing stipend_id." },
        applicant_initials: {
          type: "string",
          minLength: 2,
          maxLength: 6,
          description: "Short applicant initials (never full PII).",
        },
      },
      required: ["stipend_id", "applicant_initials"],
      additionalProperties: false,
    },
    async execute({ stipend_id, applicant_initials }) {
      return App.page.createDraft(stipend_id, applicant_initials);
    },
  });
}
