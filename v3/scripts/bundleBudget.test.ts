import { describe, expect, test } from "bun:test";
import {
  type AssetSizer,
  type BundleBudgetConfig,
  evaluateBundleBudgets,
  formatBundleReport,
  parseManifestJson,
  type ViteManifest,
} from "./bundleBudget.ts";

const stubSizer =
  (sizes: Record<string, { readonly rawBytes: number; readonly gzipBytes: number }>): AssetSizer =>
  (file) =>
    sizes[file] ?? { rawBytes: 0, gzipBytes: 0 };

const config: BundleBudgetConfig = {
  entryJs: { label: "client entry JS", maxGzipBytes: 100_000 },
  entryCss: { label: "client entry CSS", maxGzipBytes: 20_000 },
  routes: [{ label: "route: EventPage", entryKey: "src/features/live/EventPage.ts", maxGzipBytes: 30_000 }],
  serverWorker: { label: "server worker JS", maxGzipBytes: 80_000 },
};

const manifest: ViteManifest = {
  "src/client.ts": {
    file: "assets/client.js",
    css: ["assets/client.css"],
    imports: ["_shared.js"],
    isEntry: true,
  },
  "_shared.js": {
    file: "assets/shared.js",
  },
  "src/features/live/EventPage.ts": {
    file: "assets/EventPage.js",
    imports: ["_shared.js", "_eventOnly.js"],
  },
  "_eventOnly.js": {
    file: "assets/eventOnly.js",
  },
};

describe("bundleBudget", () => {
  test("parses Vite manifest JSON and deduplicates entry chunks from lazy route closures", () => {
    const parsed = parseManifestJson(JSON.stringify(manifest));

    const sizer = stubSizer({
      "assets/client.js": { rawBytes: 120_000, gzipBytes: 40_000 },
      "assets/shared.js": { rawBytes: 60_000, gzipBytes: 20_000 },
      "assets/client.css": { rawBytes: 50_000, gzipBytes: 10_000 },
      "assets/EventPage.js": { rawBytes: 30_000, gzipBytes: 10_000 },
      "assets/eventOnly.js": { rawBytes: 24_000, gzipBytes: 8_000 },
    });

    const report = evaluateBundleBudgets(parsed, sizer, config, {
      file: "web/dist/server/server.js",
      rawBytes: 200_000,
      gzipBytes: 60_000,
    });

    expect(report.passed).toBe(true);
    expect(report.violations).toHaveLength(0);
    expect(report.metrics.map((metric) => [metric.label, metric.gzipBytes])).toEqual([
      ["client entry JS", 60_000],
      ["client entry CSS", 10_000],
      ["route: EventPage", 18_000],
      ["server worker JS", 60_000],
    ]);
  });

  test("reports violations when any target exceeds its gzip ceiling", () => {
    const sizer = stubSizer({
      "assets/client.js": { rawBytes: 300_000, gzipBytes: 90_000 },
      "assets/shared.js": { rawBytes: 80_000, gzipBytes: 25_000 },
      "assets/client.css": { rawBytes: 50_000, gzipBytes: 10_000 },
      "assets/EventPage.js": { rawBytes: 90_000, gzipBytes: 35_000 },
      "assets/eventOnly.js": { rawBytes: 10_000, gzipBytes: 3_000 },
    });

    const report = evaluateBundleBudgets(manifest, sizer, config);

    expect(report.passed).toBe(false);
    expect(report.violations.map((metric) => metric.label)).toEqual(["client entry JS", "route: EventPage"]);

    const formatted = formatBundleReport(report);
    expect(formatted).toContain("FAIL client entry JS");
    expect(formatted).toContain("FAIL route: EventPage");
    expect(formatted).toContain("Bundle budget exceeded on 2 target(s).");
  });
});
