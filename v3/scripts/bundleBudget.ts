import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";
import * as Schema from "effect/Schema";

const ManifestChunk = Schema.Struct({
  file: Schema.optionalKey(Schema.String),
  css: Schema.optionalKey(Schema.Array(Schema.String)),
  imports: Schema.optionalKey(Schema.Array(Schema.String)),
  isEntry: Schema.optionalKey(Schema.Boolean),
});

export type ManifestChunk = typeof ManifestChunk.Type;

export const ViteManifest = Schema.Record(Schema.String, ManifestChunk);

export type ViteManifest = typeof ViteManifest.Type;

export type ByteBudget = {
  readonly label: string;
  readonly maxGzipBytes: number;
};

export type RouteBudget = ByteBudget & {
  readonly entryKey: string;
};

export type BundleBudgetConfig = {
  readonly entryJs: ByteBudget;
  readonly entryCss: ByteBudget;
  readonly routes: ReadonlyArray<RouteBudget>;
  readonly serverWorker?: ByteBudget | undefined;
};

export type MeasuredMetric = {
  readonly label: string;
  readonly rawBytes: number;
  readonly gzipBytes: number;
  readonly maxGzipBytes: number;
  readonly ok: boolean;
  readonly files: ReadonlyArray<string>;
};

export type BundleBudgetReport = {
  readonly passed: boolean;
  readonly metrics: ReadonlyArray<MeasuredMetric>;
  readonly violations: ReadonlyArray<MeasuredMetric>;
};

export const DEFAULT_BUNDLE_BUDGETS: BundleBudgetConfig = {
  entryJs: { label: "client entry JS", maxGzipBytes: 256_000 },
  entryCss: { label: "client entry CSS", maxGzipBytes: 51_200 },
  routes: [
    { label: "route: EventPage (QR landing)", entryKey: "src/features/live/EventPage.ts", maxGzipBytes: 66_560 },
    { label: "route: EntryPage (registration)", entryKey: "src/features/live/EntryPage.ts", maxGzipBytes: 92_160 },
    { label: "route: LivePage (uploads)", entryKey: "src/features/live/LivePage.ts", maxGzipBytes: 184_320 },
    { label: "route: DashboardContent", entryKey: "src/routes/DashboardContent.ts", maxGzipBytes: 225_280 },
  ],
  serverWorker: { label: "server worker JS", maxGzipBytes: 256_000 },
};

export const parseManifestJson = (rawJson: string): ViteManifest =>
  Schema.decodeUnknownSync(Schema.fromJsonString(ViteManifest))(rawJson);

export type AssetClosure = {
  readonly js: ReadonlyArray<string>;
  readonly css: ReadonlyArray<string>;
};

export const collectClosure = (
  manifest: ViteManifest,
  rootKey: string,
  skipFiles: ReadonlySet<string>,
): AssetClosure => {
  const js: Array<string> = [];
  const css: Array<string> = [];
  const seenKeys = new Set<string>();
  const seenFiles = new Set<string>(skipFiles);

  const visit = (key: string) => {
    if (seenKeys.has(key)) {
      return;
    }

    seenKeys.add(key);

    const chunk = manifest[key];

    if (!chunk) {
      return;
    }

    if (chunk.file !== undefined && !seenFiles.has(chunk.file)) {
      seenFiles.add(chunk.file);
      js.push(chunk.file);
    }

    for (const style of chunk.css ?? []) {
      if (!seenFiles.has(style)) {
        seenFiles.add(style);
        css.push(style);
      }
    }

    for (const imported of chunk.imports ?? []) {
      visit(imported);
    }
  };

  visit(rootKey);

  return { js, css };
};

export type AssetSizer = (relativePath: string) => { readonly rawBytes: number; readonly gzipBytes: number };

export const createDiskSizer = (outDir: string): AssetSizer => {
  const cache = new Map<string, { readonly rawBytes: number; readonly gzipBytes: number }>();

  return (relativePath: string) => {
    const cached = cache.get(relativePath);

    if (cached !== undefined) {
      return cached;
    }

    const bytes = readFileSync(resolve(outDir, relativePath));
    const measured = { rawBytes: bytes.byteLength, gzipBytes: gzipSync(bytes).byteLength };
    cache.set(relativePath, measured);

    return measured;
  };
};

const sumFiles = (files: ReadonlyArray<string>, sizer: AssetSizer) => {
  let rawBytes = 0;
  let gzipBytes = 0;

  for (const file of files) {
    const size = sizer(file);
    rawBytes += size.rawBytes;
    gzipBytes += size.gzipBytes;
  }

  return { rawBytes, gzipBytes };
};

export const evaluateBundleBudgets = (
  manifest: ViteManifest,
  sizer: AssetSizer,
  config: BundleBudgetConfig = DEFAULT_BUNDLE_BUDGETS,
  serverWorkerSize?: { readonly file: string; readonly rawBytes: number; readonly gzipBytes: number } | undefined,
): BundleBudgetReport => {
  const entryKey = manifest["src/client.ts"]
    ? "src/client.ts"
    : Object.entries(manifest).find(([, item]) => item.isEntry)?.[0];

  const metrics: Array<MeasuredMetric> = [];
  const skipFiles = new Set<string>();

  if (entryKey !== undefined) {
    const entryClosure = collectClosure(manifest, entryKey, new Set());

    for (const file of entryClosure.js) {
      skipFiles.add(file);
    }

    for (const file of entryClosure.css) {
      skipFiles.add(file);
    }

    const jsSizes = sumFiles(entryClosure.js, sizer);

    metrics.push({
      label: config.entryJs.label,
      rawBytes: jsSizes.rawBytes,
      gzipBytes: jsSizes.gzipBytes,
      maxGzipBytes: config.entryJs.maxGzipBytes,
      ok: jsSizes.gzipBytes <= config.entryJs.maxGzipBytes,
      files: entryClosure.js,
    });

    const cssSizes = sumFiles(entryClosure.css, sizer);

    metrics.push({
      label: config.entryCss.label,
      rawBytes: cssSizes.rawBytes,
      gzipBytes: cssSizes.gzipBytes,
      maxGzipBytes: config.entryCss.maxGzipBytes,
      ok: cssSizes.gzipBytes <= config.entryCss.maxGzipBytes,
      files: entryClosure.css,
    });
  }

  for (const route of config.routes) {
    if (!manifest[route.entryKey]) {
      continue;
    }

    const closure = collectClosure(manifest, route.entryKey, skipFiles);
    const jsSizes = sumFiles(closure.js, sizer);

    metrics.push({
      label: route.label,
      rawBytes: jsSizes.rawBytes,
      gzipBytes: jsSizes.gzipBytes,
      maxGzipBytes: route.maxGzipBytes,
      ok: jsSizes.gzipBytes <= route.maxGzipBytes,
      files: closure.js,
    });
  }

  if (config.serverWorker !== undefined && serverWorkerSize !== undefined) {
    metrics.push({
      label: config.serverWorker.label,
      rawBytes: serverWorkerSize.rawBytes,
      gzipBytes: serverWorkerSize.gzipBytes,
      maxGzipBytes: config.serverWorker.maxGzipBytes,
      ok: serverWorkerSize.gzipBytes <= config.serverWorker.maxGzipBytes,
      files: [serverWorkerSize.file],
    });
  }

  const violations = metrics.filter((metric) => !metric.ok);

  return {
    passed: violations.length === 0,
    metrics,
    violations,
  };
};

const formatKb = (bytes: number) => `${(bytes / 1024).toFixed(1)} kB`;

export const formatBundleReport = (report: BundleBudgetReport): string => {
  const lines = report.metrics.map((metric) => {
    const status = metric.ok ? "OK  " : "FAIL";
    const pct = Math.round((metric.gzipBytes / metric.maxGzipBytes) * 100);

    return `${status} ${metric.label.padEnd(32)} ${formatKb(metric.gzipBytes).padStart(9)} gz / ${formatKb(metric.maxGzipBytes).padStart(8)} (${String(pct).padStart(3)}%)  [raw ${formatKb(metric.rawBytes)}]`;
  });

  if (!report.passed) {
    lines.push("", `Bundle budget exceeded on ${report.violations.length} target(s).`);
  }

  return lines.join("\n");
};

export const checkClientDistDir = (
  clientOutDir: string,
  config: BundleBudgetConfig = DEFAULT_BUNDLE_BUDGETS,
  serverWorkerPath?: string | undefined,
): BundleBudgetReport => {
  const manifestPath = resolve(clientOutDir, ".vite/manifest.json");
  const manifest = parseManifestJson(readFileSync(manifestPath, "utf8"));
  const sizer = createDiskSizer(clientOutDir);

  let serverWorkerSize: { readonly file: string; readonly rawBytes: number; readonly gzipBytes: number } | undefined;

  if (serverWorkerPath !== undefined && existsSync(serverWorkerPath)) {
    const bytes = readFileSync(serverWorkerPath);

    serverWorkerSize = {
      file: serverWorkerPath,
      rawBytes: bytes.byteLength,
      gzipBytes: gzipSync(bytes).byteLength,
    };
  }

  return evaluateBundleBudgets(manifest, sizer, config, serverWorkerSize);
};
