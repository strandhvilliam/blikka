import type { ExportLayout, ExportScope, ExportSummary } from "@/api/exports.ts";

const DEFAULT_CLI_API_URL = "https://api.blikka.se";

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

export const formatExportBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }

  let value = bytes;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const unit = BYTE_UNITS[unitIndex] ?? "B";

  return unitIndex === 0 ? `${Math.round(value)} ${unit}` : `${value.toFixed(1)} ${unit}`;
};

export const buildCliPullCommand = (opts: {
  readonly token: string;
  readonly competitionSlug: string;
  readonly apiUrl?: string | undefined;
}): string => {
  const safeSlug = opts.competitionSlug.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "export";
  const normalizedApi = opts.apiUrl?.trim().replace(/\/+$/, "");
  const apiFlag = normalizedApi && normalizedApi !== DEFAULT_CLI_API_URL ? ` --api ${normalizedApi}` : "";

  return `npx @blikka/cli export pull ${opts.token} --out ./${safeSlug}${apiFlag}`;
};

export const layoutLabel = (layout: ExportLayout): string => (layout === "by_topic" ? "By topic" : "By participant");

export const describeExportScope = (
  item: { readonly scope: ExportScope; readonly scope_id: string | null },
  lookups: {
    readonly classes: ReadonlyArray<{ readonly id: string; readonly name: string }>;
    readonly topics: ReadonlyArray<{ readonly id: string; readonly name: string; readonly position: number }>;
    readonly rounds: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  },
): string => {
  if (item.scope === "all") {
    return "All photos";
  }

  if (item.scope === "class") {
    const found = lookups.classes.find((entry) => entry.id === item.scope_id);

    return found ? `Class: ${found.name}` : "Single class";
  }

  if (item.scope === "topic") {
    const found = lookups.topics.find((entry) => entry.id === item.scope_id);

    return found ? `Topic ${String(found.position).padStart(2, "0")}: ${found.name}` : "Single topic";
  }

  if (item.scope === "round") {
    const found = lookups.rounds.find((entry) => entry.id === item.scope_id);

    return found ? `Round: ${found.name}` : "Judging round";
  }

  return "Single participant";
};

export const isExportExpired = (item: Pick<ExportSummary, "expires_at">, nowMs: number): boolean => {
  const expiresMs = new Date(item.expires_at).getTime();

  return Number.isFinite(expiresMs) && expiresMs <= nowMs;
};
