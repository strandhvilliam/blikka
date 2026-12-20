import type { ContactSheetPaperSize } from "./schemas.ts";

export const contactSheetObjectKey = (
  competitionId: string,
  participantId: string,
  paperSize: ContactSheetPaperSize,
  sheetId: string,
): string => `contact-sheets/${competitionId}/${participantId}/${paperSize}-${sheetId}.pdf`;

export const formatReferenceNumber = (
  format: { readonly referencePrefix: string | null; readonly referenceDigits: number | null },
  reference: number,
): string => {
  const digits = String(reference).padStart(format.referenceDigits ?? 0, "0");

  return format.referencePrefix ? `${format.referencePrefix}-${digits}` : digits;
};

export const contactSheetFilename = (
  competitionSlug: string,
  reference: string,
  paperSize: ContactSheetPaperSize,
): string => {
  const safeSlug = competitionSlug.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "event";
  const safeRef = reference.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "participant";

  return `${safeSlug}-${safeRef}-contact-sheet-${paperSize}.pdf`;
};
