import { App } from "./site.js";

export function registerActions(actions) {
  actions.register({
    name: "list_programs",
    description:
      "Return public STEM Merit Foundation grant programs and deterministic eligibility criteria (min_gpa, allowed_majors, max_income_tier, regions, requires_first_gen, award_usd, deadline).",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: {
      type: "object",
      properties: {
        major: {
          type: "string",
          description: "Optional major code filter such as CS, EE, BIO, MATH, or all.",
        },
      },
      additionalProperties: false,
    },
    async execute(args = {}) {
      return App.page.listPrograms(args);
    },
  });

  actions.register({
    name: "create_application_draft",
    description:
      "Create a local application draft token on the STEM Merit Foundation page for a selected program_id.",
    effect: "write",
    availability: "local-only",
    callerOrigins: [],
    inputSchema: {
      type: "object",
      properties: {
        program_id: { type: "string", description: "Target STEM grant program_id." },
        applicant_initials: {
          type: "string",
          minLength: 2,
          maxLength: 6,
          description: "Short applicant initials (never full PII).",
        },
      },
      required: ["program_id", "applicant_initials"],
      additionalProperties: false,
    },
    async execute({ program_id, applicant_initials }) {
      return App.page.createDraft(program_id, applicant_initials);
    },
  });
}
