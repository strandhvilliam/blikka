import { defineRule, eslintCompatPlugin } from "@oxlint/plugins";

const noWindowReloadRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow full-page window.location.reload() calls in SPA code.",
    },
    messages: {
      windowReload:
        "Invalidate Effect UI queries or navigate through the Router instead of calling `location.reload()`.",
    },
  },
  createOnce(context) {
    return {
      CallExpression(node) {
        if (node.callee.type !== "MemberExpression" || node.callee.computed) {
          return;
        }

        if (node.callee.property.type !== "Identifier" || node.callee.property.name !== "reload") {
          return;
        }

        const target = node.callee.object;

        const isLocation =
          (target.type === "Identifier" && target.name === "location") ||
          (target.type === "MemberExpression" &&
            !target.computed &&
            target.object.type === "Identifier" &&
            (target.object.name === "window" || target.object.name === "globalThis") &&
            target.property.type === "Identifier" &&
            target.property.name === "location");

        if (isLocation) {
          context.report({ node, messageId: "windowReload" });
        }
      },
    };
  },
});

const webGuardrailsPlugin = eslintCompatPlugin({
  meta: { name: "web-guardrails" },
  rules: {
    "no-window-reload": noWindowReloadRule,
  },
});

export default webGuardrailsPlugin;
