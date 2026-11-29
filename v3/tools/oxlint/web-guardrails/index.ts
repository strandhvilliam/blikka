import { defineRule, eslintCompatPlugin } from "@oxlint/plugins";

const deprecatedQueryMethods = new Set(["prefetchQuery", "fetchQuery", "ensureQueryData"]);

const uiSdkRoles = new Map([
  ["dialog", "@ui-sdk/react/dialog"],
  ["alertdialog", "@ui-sdk/react/alert-dialog"],
  ["listbox", "@ui-sdk/react/select or @ui-sdk/react/combobox"],
  ["menu", "@ui-sdk/react/menu"],
  ["tablist", "@ui-sdk/react/tabs"],
  ["progressbar", "@ui-sdk/react/progress"],
]);

const noDeprecatedQueryLoaderRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow deprecated TanStack Query loader methods in favor of context.load or queryClient.query.",
    },
    messages: {
      deprecatedQueryMethod:
        "Use `context.load(options)` in route loaders or `queryClient.query(options)` instead of deprecated `{{method}}`.",
    },
  },
  createOnce(context) {
    return {
      CallExpression(node) {
        if (node.callee.type !== "MemberExpression" || node.callee.computed) {
          return;
        }

        if (node.callee.property.type !== "Identifier") {
          return;
        }

        const method = node.callee.property.name;

        if (deprecatedQueryMethods.has(method)) {
          context.report({ node, messageId: "deprecatedQueryMethod", data: { method } });
        }
      },
    };
  },
});

const noHandRolledUiRoleRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow hand-rolled ARIA widget roles where @ui-sdk/react provides a primitive.",
    },
    messages: {
      handRolledRole: 'Use {{primitive}} instead of hand-rolling `role="{{role}}"`.',
    },
  },
  createOnce(context) {
    return {
      JSXAttribute(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "role") {
          return;
        }

        if (!node.value || node.value.type !== "Literal" || !node.value.raw) {
          return;
        }

        const quote = node.value.raw[0];

        if (quote !== '"' && quote !== "'") {
          return;
        }

        const role = String(node.value.value);
        const primitive = uiSdkRoles.get(role);

        if (primitive) {
          context.report({ node, messageId: "handRolledRole", data: { role, primitive } });
        }
      },
    };
  },
});

const noWindowReloadRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow full-page window.location.reload() calls in SPA code.",
    },
    messages: {
      windowReload: "Use `queryClient.clear()` and `router.invalidate()` instead of `location.reload()`.",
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
    "no-deprecated-query-loader": noDeprecatedQueryLoaderRule,
    "no-hand-rolled-ui-role": noHandRolledUiRoleRule,
    "no-window-reload": noWindowReloadRule,
  },
});

export default webGuardrailsPlugin;
