import { paraglideVitePlugin } from "@inlang/paraglide-js";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { sentryProject } from "../sentry-project.ts";

export default defineConfig(({ mode }) => {
  const { SENTRY_AUTH_TOKEN } = loadEnv(mode, `${import.meta.dirname}/..`, "SENTRY_");

  return {
    resolve: { tsconfigPaths: true },
    build: { sourcemap: SENTRY_AUTH_TOKEN ? "hidden" : false },
    plugins: [
      // The language is a cookie the event page's switch writes, then the browser's languages, then English. There's
      // no language in the URL.
      paraglideVitePlugin({
        project: `${import.meta.dirname}/project.inlang`,
        outdir: `${import.meta.dirname}/src/paraglide`,
        strategy: ["cookie", "preferredLanguage", "baseLocale"],
        cookieName: "blikka-locale",
        cookieSameSite: "lax",
        cookieSecure: "auto",
      }),
      tailwindcss(),
      tanstackStart({ srcDirectory: "src" }),
      viteReact(),
      sentryVitePlugin({
        ...sentryProject,
        authToken: SENTRY_AUTH_TOKEN,
        disable: !SENTRY_AUTH_TOKEN,
        sourcemaps: { filesToDeleteAfterUpload: [`${import.meta.dirname}/dist/client/**/*.map`] },
      }),
    ],
  };
});
