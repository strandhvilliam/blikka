import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { type Plugin, defineConfig, loadEnv } from "vite";
import { checkClientDistDir, DEFAULT_BUNDLE_BUDGETS, formatBundleReport } from "../scripts/bundleBudget.ts";
import { sentryProject } from "../sentry-project.ts";

const ASSETS_VIRTUAL_ID = "virtual:blikka-assets";
const RESOLVED_ASSETS_VIRTUAL_ID = `\0${ASSETS_VIRTUAL_ID}`;

// Supplies the client JS and CSS asset paths to src/server.ts in both vite dev and production builds.
function blikkaAssetsPlugin(rootDir: string): Plugin {
  let isBuild = false;

  return {
    name: "blikka-assets",
    config(_, { command }) {
      isBuild = command === "build";

      return {
        environments: {
          client: {
            build: {
              manifest: true,
              rollupOptions: {
                input: resolve(rootDir, "src/client.ts"),
              },
            },
          },
        },
      };
    },
    configEnvironment(name, config, env) {
      if (env.command !== "build" || name === "client") {
        return undefined;
      }

      const existing = config.resolve?.conditions ?? [];

      if (existing.includes("production")) {
        return undefined;
      }

      return {
        resolve: {
          conditions: ["production"],
        },
      };
    },
    resolveId(id) {
      if (id === ASSETS_VIRTUAL_ID) {
        return RESOLVED_ASSETS_VIRTUAL_ID;
      }

      return undefined;
    },
    load(id) {
      if (id !== RESOLVED_ASSETS_VIRTUAL_ID) {
        return undefined;
      }

      if (!isBuild) {
        return `export const assets = { isDev: true, scripts: ["/@vite/client", "/src/client.ts"], styles: ["/src/styles.css"], routeChunks: {}, routeStyles: {} };`;
      }

      const manifestPath = resolve(rootDir, "dist/client/.vite/manifest.json");

      type ManifestChunk = {
        file?: string;
        css?: Array<string>;
        imports?: Array<string>;
        isEntry?: boolean;
      };

      // SAFETY: Vite writes .vite/manifest.json with chunk entries keyed by source path during client builds.
      const raw = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, ManifestChunk>;

      const entryKey = raw["src/client.ts"]
        ? "src/client.ts"
        : Object.entries(raw).find(([, item]) => item.isEntry)?.[0];

      const collect = (key: string, skipScripts: Set<string>, skipStyles: Set<string>) => {
        const scripts: Array<string> = [];
        const styles: Array<string> = [];
        const seen = new Set<string>();

        const visit = (currentKey: string) => {
          if (seen.has(currentKey)) {
            return;
          }

          seen.add(currentKey);
          const chunk = raw[currentKey];

          if (!chunk) {
            return;
          }

          if (chunk.file) {
            const href = `/${chunk.file}`;

            if (!skipScripts.has(href)) {
              scripts.push(href);
            }
          }

          for (const css of chunk.css ?? []) {
            const href = `/${css}`;

            if (!skipStyles.has(href)) {
              styles.push(href);
            }
          }

          for (const imp of chunk.imports ?? []) {
            visit(imp);
          }
        };

        visit(key);

        return { scripts, styles };
      };

      const entryAssets = entryKey ? collect(entryKey, new Set(), new Set()) : { scripts: [], styles: [] };
      const baseScripts = new Set(entryAssets.scripts);
      const baseStyles = new Set(entryAssets.styles);
      const routeChunks: Record<string, Array<string>> = {};
      const routeStyles: Record<string, Array<string>> = {};

      for (const [key, chunk] of Object.entries(raw)) {
        if (key === entryKey || chunk.isEntry || !key.startsWith("src/")) {
          continue;
        }

        const collected = collect(key, baseScripts, baseStyles);

        if (collected.scripts.length > 0) {
          routeChunks[key] = collected.scripts;
        }

        if (collected.styles.length > 0) {
          routeStyles[key] = collected.styles;
        }
      }

      return `export const assets = ${JSON.stringify({
        isDev: false,
        scripts: entryAssets.scripts,
        styles: entryAssets.styles,
        routeChunks,
        routeStyles,
      })};`;
    },
  };
}

function blikkaBundleBudgetPlugin(rootDir: string): Plugin {
  let clientOutDir = resolve(rootDir, "dist");

  return {
    name: "blikka-bundle-budget",
    apply: "build",
    configResolved(config) {
      const clientBuildOut = config.environments.client?.build.outDir ?? config.build.outDir;
      clientOutDir = resolve(rootDir, clientBuildOut);
    },
    closeBundle() {
      if (this.environment.name !== "client") {
        return;
      }

      if (!existsSync(resolve(clientOutDir, ".vite/manifest.json"))) {
        return;
      }

      const report = checkClientDistDir(clientOutDir, DEFAULT_BUNDLE_BUDGETS);

      if (!report.passed) {
        this.error(`\n${formatBundleReport(report)}`);
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const { SENTRY_AUTH_TOKEN } = loadEnv(mode, `${import.meta.dirname}/..`, "SENTRY_");

  return {
    resolve: { tsconfigPaths: true },
    build: { sourcemap: SENTRY_AUTH_TOKEN ? "hidden" : false },
    plugins: [
      blikkaAssetsPlugin(import.meta.dirname),
      blikkaBundleBudgetPlugin(import.meta.dirname),
      // The language is a cookie the event page's switch writes, then the browser's languages, then English. There's
      // no language in the URL.
      paraglideVitePlugin({
        project: `${import.meta.dirname}/project.inlang`,
        outdir: `${import.meta.dirname}/src/paraglide`,
        outputStructure: "locale-modules",
        strategy: ["cookie", "preferredLanguage", "baseLocale"],
        cookieName: "blikka-locale",
        cookieSameSite: "lax",
        cookieSecure: "auto",
      }),
      tailwindcss(),
      sentryVitePlugin({
        ...sentryProject,
        authToken: SENTRY_AUTH_TOKEN,
        disable: !SENTRY_AUTH_TOKEN,
        sourcemaps: { filesToDeleteAfterUpload: [`${import.meta.dirname}/dist/client/**/*.map`] },
      }),
    ],
  };
});
