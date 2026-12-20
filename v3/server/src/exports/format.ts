import type { PhotoExif } from "@blikka/photos/validate";
import type { ExportLayout, StoredExportPageItem } from "./schemas.ts";

const formatReferenceNumber = (
  format: { readonly referencePrefix: string | null; readonly referenceDigits: number | null },
  reference: number,
): string => {
  const digits = String(reference).padStart(format.referenceDigits ?? 0, "0");

  return format.referencePrefix ? `${format.referencePrefix}-${digits}` : digits;
};

const MAX_SEGMENT_LENGTH = 80;

const WINDOWS_RESERVED_NAMES = new Set([
  "con",
  "prn",
  "aux",
  "nul",
  "com1",
  "com2",
  "com3",
  "com4",
  "com5",
  "com6",
  "com7",
  "com8",
  "com9",
  "lpt1",
  "lpt2",
  "lpt3",
  "lpt4",
  "lpt5",
  "lpt6",
  "lpt7",
  "lpt8",
  "lpt9",
]);

const CONTENT_TYPE_EXTENSIONS = new Map<string, string>([
  ["image/jpeg", ".jpg"],
  ["image/jpg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
  ["image/heic", ".heic"],
  ["image/heif", ".heif"],
  ["image/tiff", ".tif"],
  ["application/pdf", ".pdf"],
  ["text/csv", ".csv"],
]);

export const exportPageObjectKey = (competitionId: string, exportId: string, page: number): string =>
  `exports/${competitionId}/${exportId}/pages/${String(page).padStart(4, "0")}.json`;

export const exportMetaObjectKey = (competitionId: string, exportId: string, filename: string): string =>
  `exports/${competitionId}/${exportId}/meta/${filename}`;

export const extensionForContentType = (contentType: string): string => {
  const normalized = contentType.split(";")[0]?.trim().toLowerCase() ?? "";

  return CONTENT_TYPE_EXTENSIONS.get(normalized) ?? ".bin";
};

export const sanitizePathSegment = (raw: string, fallback: string): string => {
  // Strip path separators, Windows-forbidden characters, and ASCII control characters.
  let cleaned = "";

  for (const ch of raw) {
    const code = ch.charCodeAt(0);

    const forbidden =
      code < 32 ||
      code === 127 ||
      ch === "/" ||
      ch === "\\" ||
      ch === ":" ||
      ch === "*" ||
      ch === "?" ||
      ch === '"' ||
      ch === "<" ||
      ch === ">" ||
      ch === "|";

    cleaned += forbidden ? " " : ch;
  }

  cleaned = cleaned
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "")
    .trim();

  if (cleaned.length > MAX_SEGMENT_LENGTH) {
    cleaned = cleaned.slice(0, MAX_SEGMENT_LENGTH).replace(/\.+$/g, "").trim();
  }

  if (cleaned.length === 0) {
    return fallback;
  }

  if (WINDOWS_RESERVED_NAMES.has(cleaned.toLowerCase())) {
    return `${cleaned}_`;
  }

  return cleaned;
};

const deduplicatePath = (candidate: string, seen: Set<string>): string => {
  const lower = candidate.toLowerCase();

  if (!seen.has(lower)) {
    seen.add(lower);

    return candidate;
  }

  const slashIndex = candidate.lastIndexOf("/");
  const dotIndex = candidate.lastIndexOf(".");
  const hasExt = dotIndex > slashIndex;
  const stem = hasExt ? candidate.slice(0, dotIndex) : candidate;
  const ext = hasExt ? candidate.slice(dotIndex) : "";

  let suffix = 2;

  while (true) {
    const next = `${stem}-${suffix}${ext}`;
    const nextLower = next.toLowerCase();

    if (!seen.has(nextLower)) {
      seen.add(nextLower);

      return next;
    }

    suffix += 1;
  }
};

export type ExportPhotoRow = {
  readonly submissionId: string;
  readonly participantId: string;
  readonly participantReference: number;
  readonly participantName: string;
  readonly participantEmail: string;
  readonly className: string | null;
  readonly divisionName: string | null;
  readonly topicPosition: number;
  readonly topicName: string;
  readonly objectKey: string;
  readonly contentType: string;
  readonly byteSize: number;
  readonly exif: PhotoExif | null;
  readonly submittedAt: Date;
};

export type ExportContactSheetRow = {
  readonly participantId: string;
  readonly participantReference: number;
  readonly participantName: string;
  readonly className: string | null;
  readonly paperSize: string;
  readonly objectKey: string;
  readonly byteSize: number;
};

export type PlannedExportPhoto = {
  readonly item: StoredExportPageItem;
  readonly row: ExportPhotoRow;
};

export type ExportPlan = {
  readonly photos: ReadonlyArray<PlannedExportPhoto>;
  readonly contactSheets: ReadonlyArray<StoredExportPageItem>;
  readonly items: ReadonlyArray<StoredExportPageItem>;
};

export const buildExportPlan = (input: {
  readonly referenceFormat: { readonly referencePrefix: string | null; readonly referenceDigits: number | null };
  readonly layout: ExportLayout;
  readonly anonymize: boolean;
  readonly photos: ReadonlyArray<ExportPhotoRow>;
  readonly contactSheets: ReadonlyArray<ExportContactSheetRow>;
}): ExportPlan => {
  const seen = new Set<string>();

  const hasAnyClass =
    input.photos.some((row) => row.className !== null) || input.contactSheets.some((row) => row.className !== null);

  const classSegment = (className: string | null): string | null => {
    if (!hasAnyClass) {
      return null;
    }

    return sanitizePathSegment(className ?? "Unassigned", "Unassigned");
  };

  const participantSegment = (reference: number, name: string): string => {
    const formattedRef = sanitizePathSegment(
      formatReferenceNumber(input.referenceFormat, reference),
      String(reference),
    );

    if (input.anonymize) {
      return formattedRef;
    }

    const safeName = sanitizePathSegment(name, "");

    return safeName.length > 0 ? `${formattedRef} - ${safeName}` : formattedRef;
  };

  const sortedPhotos = [...input.photos].sort((a, b) => {
    if (input.layout === "by_topic") {
      if (a.topicPosition !== b.topicPosition) {
        return a.topicPosition - b.topicPosition;
      }

      if (a.participantReference !== b.participantReference) {
        return a.participantReference - b.participantReference;
      }

      return a.submissionId.localeCompare(b.submissionId);
    }

    const classCompare = (a.className ?? "").localeCompare(b.className ?? "");

    if (classCompare !== 0) {
      return classCompare;
    }

    if (a.participantReference !== b.participantReference) {
      return a.participantReference - b.participantReference;
    }

    if (a.topicPosition !== b.topicPosition) {
      return a.topicPosition - b.topicPosition;
    }

    return a.submissionId.localeCompare(b.submissionId);
  });

  const plannedPhotos: Array<PlannedExportPhoto> = [];

  for (const row of sortedPhotos) {
    const cls = classSegment(row.className);
    const participant = participantSegment(row.participantReference, row.participantName);
    const topicLabel = `${String(row.topicPosition).padStart(2, "0")} - ${sanitizePathSegment(row.topicName, `topic-${row.topicPosition}`)}`;
    const ext = extensionForContentType(row.contentType);

    const segments =
      input.layout === "by_topic"
        ? [topicLabel, ...(cls ? [cls] : []), `${participant}${ext}`]
        : [...(cls ? [cls] : []), participant, `${topicLabel}${ext}`];

    const path = deduplicatePath(segments.join("/"), seen);

    plannedPhotos.push({
      row,
      item: {
        object_key: row.objectKey,
        path,
        byte_size: row.byteSize,
        content_type: row.contentType,
      },
    });
  }

  const sortedSheets = [...input.contactSheets].sort((a, b) => {
    const classCompare = (a.className ?? "").localeCompare(b.className ?? "");

    if (classCompare !== 0) {
      return classCompare;
    }

    if (a.participantReference !== b.participantReference) {
      return a.participantReference - b.participantReference;
    }

    return a.paperSize.localeCompare(b.paperSize);
  });

  const plannedSheets: Array<StoredExportPageItem> = [];

  for (const sheet of sortedSheets) {
    const cls = classSegment(sheet.className);
    const participant = participantSegment(sheet.participantReference, sheet.participantName);

    const segments =
      input.layout === "by_topic"
        ? ["contact-sheets", ...(cls ? [cls] : []), `${participant}-${sheet.paperSize}.pdf`]
        : [...(cls ? [cls] : []), participant, `contact-sheet-${sheet.paperSize}.pdf`];

    const path = deduplicatePath(segments.join("/"), seen);

    plannedSheets.push({
      object_key: sheet.objectKey,
      path,
      byte_size: sheet.byteSize,
      content_type: "application/pdf",
    });
  }

  const items: Array<StoredExportPageItem> = [];

  for (const entry of plannedPhotos) {
    items.push(entry.item);
  }

  for (const sheet of plannedSheets) {
    items.push(sheet);
  }

  return { photos: plannedPhotos, contactSheets: plannedSheets, items };
};

const escapeCsvField = (value: string): string => {
  if (value.includes(",") || value.includes('"') || value.includes("\n") || value.includes("\r")) {
    return `"${value.replace(/"/g, '""')}"`;
  }

  return value;
};

export const buildSubmissionsCsv = (
  entries: ReadonlyArray<PlannedExportPhoto>,
  referenceFormat: { readonly referencePrefix: string | null; readonly referenceDigits: number | null },
  anonymize: boolean,
): Uint8Array => {
  const header = anonymize
    ? [
        "archive_path",
        "participant_reference",
        "class",
        "division",
        "topic_position",
        "topic_name",
        "content_type",
        "byte_size",
        "camera",
        "taken_at",
        "submitted_at",
      ]
    : [
        "archive_path",
        "participant_reference",
        "participant_name",
        "participant_email",
        "class",
        "division",
        "topic_position",
        "topic_name",
        "content_type",
        "byte_size",
        "camera",
        "taken_at",
        "submitted_at",
      ];

  const lines: Array<string> = [header.join(",")];

  for (const { item, row } of entries) {
    const ref = formatReferenceNumber(referenceFormat, row.participantReference);

    const fields = anonymize
      ? [
          item.path,
          ref,
          row.className ?? "",
          row.divisionName ?? "",
          String(row.topicPosition),
          row.topicName,
          row.contentType,
          String(row.byteSize),
          row.exif?.camera ?? "",
          row.exif?.taken_at ?? "",
          row.submittedAt.toISOString(),
        ]
      : [
          item.path,
          ref,
          row.participantName,
          row.participantEmail,
          row.className ?? "",
          row.divisionName ?? "",
          String(row.topicPosition),
          row.topicName,
          row.contentType,
          String(row.byteSize),
          row.exif?.camera ?? "",
          row.exif?.taken_at ?? "",
          row.submittedAt.toISOString(),
        ];

    lines.push(fields.map(escapeCsvField).join(","));
  }

  return new TextEncoder().encode(`${lines.join("\r\n")}\r\n`);
};

export const paginateExportItems = (
  items: ReadonlyArray<StoredExportPageItem>,
  pageSize: number,
): ReadonlyArray<ReadonlyArray<StoredExportPageItem>> => {
  const pages: Array<ReadonlyArray<StoredExportPageItem>> = [];

  for (let offset = 0; offset < items.length; offset += pageSize) {
    pages.push(items.slice(offset, offset + pageSize));
  }

  return pages;
};
