import { App } from "../site.js";

export function registerActions(actions) {
  actions.register({
    name: "list_programs",
    description:
      "Return public STEM Merit Foundation grant programs and deterministic eligibility criteria.",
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
}
