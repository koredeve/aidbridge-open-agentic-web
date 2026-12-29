import { App } from "../site.js";

export function registerActions(actions) {
  actions.register({
    name: "list_stipends",
    description:
      "Return public Civic Housing Stipend Board programs and deterministic eligibility criteria.",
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
}
