import { presets } from "@effect/tsgo/oxlint-presets";
import { defineConfig } from "oxlint";

export default defineConfig({
  extends: [presets.strict],
  plugins: ["typescript", "unicorn", "oxc", "import"],
  categories: {
    correctness: "error",
  },
  jsPlugins: [
    {
      name: "anti-slop",
      specifier: "./tools/oxlint/anti-slop/index.ts",
    },
    {
      name: "anti-slop-effect",
      specifier: "./tools/oxlint/anti-slop/effect/index.ts",
    },
    {
      name: "effect",
      specifier: "oxlint-plugin-effect/plugin",
    },
    {
      name: "enfect",
      specifier: "@enfect/oxlint",
    },
    {
      name: "web-guardrails",
      specifier: "./tools/oxlint/web-guardrails/index.ts",
    },
  ],
  rules: {
    curly: ["error", "all"],
    "import/no-cycle": "error",
    "no-unused-vars": [
      "error",
      {
        ignoreRestSiblings: true,
      },
    ],
    "oxc/no-accumulating-spread": "error",

    // Core anti-slop rules
    "anti-slop/no-array-filter-map": "error",
    "anti-slop/no-reduce-accumulator-copy": "error",
    "anti-slop/no-chained-type-assertions": "error",
    "anti-slop/no-conditional-empty-object-spread": "error",
    "anti-slop/no-known-value-widening": "error",
    "anti-slop/no-module-mocking": "error",
    "anti-slop/no-object-parameters": "error",
    "anti-slop/no-reflect-apply": "error",
    "anti-slop/no-reflect-get": "error",
    "anti-slop/no-reprovide-ambient-service": "error",
    "anti-slop/no-runtime-typeof": "error",
    "anti-slop/no-shape-in-symbol-names": "error",
    "anti-slop/no-unknown-parameters": "error",
    "anti-slop/no-unknown-returns": "error",
    "anti-slop/no-unknown-type-aliases": "error",
    "anti-slop/no-unsafe-dictionary-type": "error",
    "anti-slop/no-widen-then-assert": "error",
    "anti-slop/require-readable-spacing": "error",
    "anti-slop/require-safety-comment-for-type-assertion": "error",

    // Vendored Effect AST rules (anti-slop-effect)
    "anti-slop-effect/no-manual-effect-error-tag": "error",
    "anti-slop-effect/no-manual-tag-comparison": "error",
    "anti-slop-effect/no-manual-tagged-construction": "error",
    "anti-slop-effect/no-manual-tagged-type": "error",
    "anti-slop-effect/no-ordie-in-service-construction": "error",
    "anti-slop-effect/no-service-constructor-imports": "error",
    "anti-slop-effect/no-service-parameters": "error",
    "anti-slop-effect/no-static-effect-service-forwarders": "error",
    "anti-slop-effect/no-unbounded-retry": "error",
    "anti-slop-effect/prefer-effect-match": "error",
    "anti-slop-effect/prefer-tagged-error-handling": "error",
    "anti-slop-effect/prefer-yield-service": "error",
    "anti-slop-effect/require-cause-when-narrowing": "error",
    "anti-slop-effect/require-operation-span": "error",
    "anti-slop-effect/throw-in-effect-gen": "error",

    // Effect runtime rules (cevr/effect-oxlint)
    "effect/noAliasTestLayer": "error",
    "effect/noEagerAcquire": "error",
    "effect/noManagedRuntimeInEffect": "error",
    "effect/noPerCallCacheConstruction": "error",
    "effect/noPointFreeLog": "error",
    "effect/noRunCollectOnUnboundedStream": "error",
    "effect/noSilentCatchAll": "error",
    "effect/noUnboundedConcurrency": "error",
    "effect/requireSuppressionReason": "error",
    "effect/requireForceKillAfter": "error",
    "effect/noDynamicImports": "error",

    // Effect convention rules (mpsuesser/enfect)
    "enfect/effect-promise-vs-trypromise": "error",
    "enfect/prefer-redacted-config": "error",
    "enfect/avoid-option-getorthrow": "error",
    "enfect/effect-run-in-body": "error",
    "enfect/no-cause-in-http-response": "error",
    "enfect/no-effect-ignore-then-as": "error",
    "enfect/avoid-expect-in-if": "error",
    "enfect/yield-in-for-loop": "warn",
    "enfect/prefer-duration-constructors": "error",
    "enfect/avoid-mutable-state": "error",

    // Additional type-aware @effect/tsgo rules beyond presets.strict
    "effecttsgo/any-unknown-in-error-context": "error",
    "effecttsgo/unsafe-effect-type-assertion": "error",
    "effecttsgo/effect-try-without-catch": "error",
    "effecttsgo/strict-effect-provide": "error",
    "effecttsgo/missing-concurrency-option": "error",
    "effecttsgo/missing-effect-service-dependency": "error",
    "effecttsgo/prefer-schema-tagged-error": "error",
    "effecttsgo/service-not-as-class": "error",
    "effecttsgo/nested-effect-gen-yield": "error",

    // Effect 4.2 marks effect/ui (@experimental) and effect/http + effect/http-api (@unstable).
    "effecttsgo/experimental-api-usage": "off",
    "effecttsgo/unstable-api-usage": "off",
    // Schema.TaggedError already carries a unique literal _tag and no-manual-tagged-construction prevents plain copies.
    "effecttsgo/schema-class-missing-brand": "off",
  },
  overrides: [
    {
      files: ["**/*.test.*", "**/*.spec.*", "server/src/db/testDb.ts", "server/src/kit/property.ts"],
      rules: {
        "anti-slop-effect/throw-in-effect-gen": "off",
        "anti-slop-effect/no-service-parameters": "off",
        "effect/noUnboundedConcurrency": "off",
        "effecttsgo/strict-effect-provide": "off",
        "enfect/effect-promise-vs-trypromise": "off",
        "enfect/avoid-option-getorthrow": "off",
        "enfect/effect-run-in-body": "off",
      },
    },
    {
      files: [
        "server/src/api.ts",
        "web/src/client.ts",
        "web/src/routes/serverHandler.ts",
        "scripts/**",
        "server/scripts/**",
      ],
      rules: {
        "effecttsgo/strict-effect-provide": "off",
        "enfect/effect-run-in-body": "off",
      },
    },
    {
      files: ["server/src/**", "packages/**"],
      rules: {
        "anti-slop/no-instanceof": "error",
      },
    },
    {
      files: ["**/*.cjs", "**/*.mjs", "**/*.config.js"],
      rules: {
        "effect/noDynamicImports": "off",
      },
    },
    {
      files: ["packages/photos/src/**"],
      excludeFiles: ["packages/photos/src/**/*.test.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: [
                  "@blikka/server",
                  "@blikka/web",
                  "**/server/**",
                  "**/web/**",
                  "drizzle-orm",
                  "drizzle-orm/*",
                  "pg",
                  "better-auth",
                  "better-auth/*",
                  "alchemy",
                  "alchemy/*",
                  "@alchemy.run/*",
                  "@sentry/*",
                ],
                message:
                  "packages/photos is pure shared photo logic and must not import server, web, database, auth, or infrastructure modules.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["packages/photos/src/**"],
      excludeFiles: ["packages/photos/src/**/*.test.ts", "packages/photos/src/exif.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: [
                  "@blikka/server",
                  "@blikka/web",
                  "**/server/**",
                  "**/web/**",
                  "drizzle-orm",
                  "drizzle-orm/*",
                  "pg",
                  "better-auth",
                  "better-auth/*",
                  "alchemy",
                  "alchemy/*",
                  "@alchemy.run/*",
                  "@sentry/*",
                ],
                message:
                  "packages/photos is pure shared photo logic and must not import server, web, database, auth, or infrastructure modules.",
              },
              {
                group: ["exifreader"],
                message:
                  "Keep exifreader isolated to @blikka/photos/exif so validation schemas stay lightweight in browser bundles.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["server/src/**"],
      excludeFiles: ["server/src/sentry/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["@sentry/cloudflare"],
                message:
                  "Report through captureException in server/src/sentry; a direct Sentry call may read another request's scope.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["server/src/**/schemas.ts", "server/src/kit/**"],
      excludeFiles: ["server/src/**/*.test.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["@sentry/cloudflare"],
                message:
                  "Report through captureException in server/src/sentry; a direct Sentry call may read another request's scope.",
              },
              {
                group: [
                  "drizzle-orm",
                  "drizzle-orm/*",
                  "pg",
                  "better-auth",
                  "better-auth/*",
                  "alchemy",
                  "alchemy/*",
                  "@alchemy.run/*",
                  "../db/*",
                  "**/service.ts",
                  "**/endpoints.ts",
                  "../handlers.ts",
                  "../api.ts",
                  "../observability.ts",
                ],
                message:
                  "Schema and kit modules define pure data contracts and helpers; do not import database, auth, infrastructure, endpoints, or services.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["server/src/**/endpoints.ts"],
      excludeFiles: ["server/src/**/*.test.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["@sentry/cloudflare"],
                message:
                  "Report through captureException in server/src/sentry; a direct Sentry call may read another request's scope.",
              },
              {
                group: [
                  "drizzle-orm",
                  "drizzle-orm/*",
                  "pg",
                  "better-auth",
                  "better-auth/*",
                  "alchemy",
                  "alchemy/*",
                  "@alchemy.run/*",
                  "../db/*",
                  "**/service.ts",
                  "../handlers.ts",
                  "../api.ts",
                  "../observability.ts",
                  "../auth/Auth.ts",
                ],
                message:
                  "Endpoint modules declare HTTP contracts only and must not import services, database, auth runtime, or infrastructure.",
              },
            ],
          },
        ],
      },
    },
    {
      files: [
        "server/src/**/service.ts",
        "server/src/**/*Repo.ts",
        "server/src/db/Db.ts",
        "server/src/storage/Storage.ts",
        "server/src/media/ImageTransformer.ts",
        "server/src/contactSheets/ContactSheetQueue.ts",
        "server/src/contactSheets/ContactSheetRenderer.ts",
        "server/src/live/Live*.ts",
        "server/src/rounds/RoundEnrollment.ts",
        "server/src/participants/ProgressService.ts",
      ],
      excludeFiles: ["server/src/**/*.test.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["@sentry/cloudflare"],
                message:
                  "Report through captureException in server/src/sentry; a direct Sentry call may read another request's scope.",
              },
              {
                group: [
                  "alchemy",
                  "alchemy/*",
                  "@alchemy.run/*",
                  "../infra/*",
                  "../api.ts",
                  "../handlers.ts",
                  "**/endpoints.ts",
                  "../observability.ts",
                ],
                message:
                  "Domain services and repos must not import Alchemy infrastructure, HTTP endpoints, handlers, or Worker entrypoints.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["web/src/**"],
      rules: {
        "web-guardrails/no-window-reload": "error",
        // effect/ui component props use Schema.Number; server/ and packages/ keep Schema.Finite enforced.
        "effecttsgo/schema-number": "off",
      },
    },
    {
      files: ["web/src/**"],
      excludeFiles: ["web/src/**/*.test.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["@blikka/server", "**/server/**"],
                message: "The website shares only the generated OpenAPI contract in api.gen.ts.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["web/src/lib/**"],
      excludeFiles: ["web/src/lib/**/*.test.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["@blikka/server", "**/server/**"],
                message: "The website shares only the generated OpenAPI contract in api.gen.ts.",
              },
              {
                group: ["@/api/*", "@/components/*", "@/features/*", "@/routes/*"],
                message: "lib/ is the bottom layer and must not import from api/, components/, features/, or routes/.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["web/src/api/**"],
      excludeFiles: ["web/src/api/**/*.test.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["@blikka/server", "**/server/**"],
                message: "The website shares only the generated OpenAPI contract in api.gen.ts.",
              },
              {
                group: ["@/components/*", "@/features/*", "@/routes/*"],
                message: "api/ must not import from components/, features/, or routes/.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["web/src/components/**"],
      excludeFiles: ["web/src/components/**/*.test.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["@blikka/server", "**/server/**"],
                message: "The website shares only the generated OpenAPI contract in api.gen.ts.",
              },
              {
                group: ["@/features/*"],
                message: "components/ is shared UI and must not import from features/.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["web/src/features/**"],
      excludeFiles: ["web/src/features/**/*.test.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["@blikka/server", "**/server/**"],
                message: "The website shares only the generated OpenAPI contract in api.gen.ts.",
              },
              {
                group: ["@/features/*"],
                message:
                  "Features must not import from sibling features. Use relative imports within a feature or move shared code to components/, api/, or lib/.",
              },
            ],
          },
        ],
      },
    },
  ],
  ignorePatterns: [
    ".agent/**",
    ".agents/**",
    ".claude/**",
    ".codex/**",
    ".continue/**",
    ".cursor/**",
    ".gemini/**",
    ".opencode/**",
    ".pi/**",
    ".roo/**",
    ".windsurf/**",
    "tools/oxlint/anti-slop/**",
    "web/src/paraglide/**",
    "**/*.gen.ts",
    "server/drizzle/**",
  ],
});
