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

export const buildCliPullCommand = (opts: { readonly token: string; readonly apiUrl?: string | undefined }): string => {
  const normalizedApi = opts.apiUrl?.trim().replace(/\/+$/, "");
  const apiFlag = normalizedApi && normalizedApi !== DEFAULT_CLI_API_URL ? ` --api ${normalizedApi}` : "";

  return `npx @blikka/cli export pull ${opts.token}${apiFlag}`;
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

const EXPIRING_SOON_MS = 24 * 60 * 60 * 1000;

export const isExportExpiringSoon = (item: Pick<ExportSummary, "expires_at">, nowMs: number): boolean => {
  const expiresMs = new Date(item.expires_at).getTime();

  return Number.isFinite(expiresMs) && expiresMs > nowMs && expiresMs - nowMs <= EXPIRING_SOON_MS;
};

export const sampleParticipantReference = (
  opts: {
    readonly referencePrefix: string | null;
    readonly referenceDigits: number | null;
  },
  index = 1,
): string => {
  const digits = String(index).padStart(opts.referenceDigits ?? 4, "0");

  return opts.referencePrefix ? `${opts.referencePrefix}-${digits}` : digits;
};

export type ExportTreeLine = {
  readonly text: string;
  readonly note?: string | undefined;
};

export const buildExportTreePreview = (opts: {
  readonly slug: string;
  readonly layout: ExportLayout;
  readonly sampleClassName: string | null;
  readonly sampleReference: string;
  readonly secondReference?: string | undefined;
  readonly sampleTopicPosition: string;
  readonly secondTopicPosition?: string | null | undefined;
  readonly includeMetadataCsv: boolean;
  readonly anonymize: boolean;
  readonly includeContactSheets: boolean;
}): ReadonlyArray<ExportTreeLine> => {
  const lines: Array<ExportTreeLine> = [{ text: `${opts.slug}/` }];

  if (opts.includeMetadataCsv) {
    lines.push({
      text: "├── submissions.csv",
      note: opts.anonymize ? "names & emails omitted" : undefined,
    });
  }

  if (opts.layout === "by_participant") {
    const files: Array<string> = [`${opts.sampleTopicPosition}.jpg`];

    if (opts.secondTopicPosition) {
      files.push(`${opts.secondTopicPosition}.jpg`);
    }

    if (opts.includeContactSheets) {
      files.push("contact-sheet-a4.pdf");
    }

    const fileIndent = opts.sampleClassName ? "        " : "    ";

    if (opts.sampleClassName) {
      lines.push({ text: `└── ${opts.sampleClassName}/` });
      lines.push({ text: `    └── ${opts.sampleReference}/` });
    } else {
      lines.push({ text: `└── ${opts.sampleReference}/` });
    }

    for (const [index, file] of files.entries()) {
      const branch = index === files.length - 1 ? "└──" : "├──";
      lines.push({ text: `${fileIndent}${branch} ${file}` });
    }

    return lines;
  }

  if (opts.includeContactSheets) {
    lines.push({ text: "├── contact-sheets/" });

    if (opts.sampleClassName) {
      lines.push({ text: `│   └── ${opts.sampleClassName}/` });
      lines.push({ text: `│       └── ${opts.sampleReference}-a4.pdf` });
    } else {
      lines.push({ text: `│   └── ${opts.sampleReference}-a4.pdf` });
    }
  }

  const photoFiles = opts.secondReference
    ? [`${opts.sampleReference}.jpg`, `${opts.secondReference}.jpg`]
    : [`${opts.sampleReference}.jpg`];

  const photoIndent = opts.sampleClassName ? "        " : "    ";

  lines.push({ text: `└── ${opts.sampleTopicPosition}/` });

  if (opts.sampleClassName) {
    lines.push({ text: `    └── ${opts.sampleClassName}/` });
  }

  for (const [index, file] of photoFiles.entries()) {
    const branch = index === photoFiles.length - 1 ? "└──" : "├──";
    lines.push({ text: `${photoIndent}${branch} ${file}` });
  }

  return lines;
};

export const describeExportIncludes = (
  item: Pick<ExportSummary, "include_metadata_csv" | "anonymize" | "include_contact_sheets">,
): string => {
  const parts: Array<string> = [];

  if (item.include_metadata_csv) {
    parts.push(item.anonymize ? "Anonymized CSV" : "CSV");
  }

  if (item.include_contact_sheets) {
    parts.push("Contact sheets");
  }

  return parts.length > 0 ? parts.join(", ") : "Photos only";
};
