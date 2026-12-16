import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { checkClientDistDir, DEFAULT_BUNDLE_BUDGETS, formatBundleReport } from "./bundleBudget.ts";

const rootDir = resolve(import.meta.dirname, "..");

const candidateDirs = [resolve(rootDir, "web/dist/client"), resolve(rootDir, "web/dist")];
const clientOutDir = candidateDirs.find((dir) => existsSync(resolve(dir, ".vite/manifest.json")));

if (clientOutDir === undefined) {
  console.error("No Vite client manifest found in web/dist/client or web/dist.");
  console.error("Build web first (e.g. `bun --cwd web vite build`) and re-run `bun run check:bundle`.");
  process.exit(1);
}

const serverWorkerPath = resolve(rootDir, "web/dist/server/server.js");
const report = checkClientDistDir(clientOutDir, DEFAULT_BUNDLE_BUDGETS, serverWorkerPath);

console.log(formatBundleReport(report));

if (!report.passed) {
  process.exit(1);
}
