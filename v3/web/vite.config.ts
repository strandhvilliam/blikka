import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { type Plugin, defineConfig, loadEnv } from "vite";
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
        return `export const assets = { isDev: true, scripts: ["/@vite/client", "/src/client.ts"], styles: ["/src/styles.css"] };`;
      }

      const manifestPath = resolve(rootDir, "dist/client/.vite/manifest.json");

      // SAFETY: Vite writes .vite/manifest.json with chunk entries keyed by source path during client builds.
      const raw = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<
        string,
        { file?: string; css?: Array<string>; isEntry?: boolean }
      >;

      const entry = raw["src/client.ts"] ?? Object.values(raw).find((item) => item.isEntry);
      const scripts = entry?.file ? [`/${entry.file}`] : [];
      const styles = (entry?.css ?? []).map((href) => `/${href}`);

      return `export const assets = ${JSON.stringify({ isDev: false, scripts, styles })};`;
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
