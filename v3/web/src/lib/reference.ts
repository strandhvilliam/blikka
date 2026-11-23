// A participant number is stored as a plain integer. The event's settings only change how it reads: prefix SW makes
// 42 read SW-42, and 4 digits make it SW-0042.

export const MAX_REFERENCE = 999_999_999;

export type ReferenceMode = "assigned" | "typed";

// Worded the same in the event setup and in Settings.
export const referenceModeQuestion = "How do participants get their number?";

export const referenceModes = [
  {
    value: "assigned",
    label: "Blikka gives each one a number",
    description: "The next number when they register: 1, 2, 3 and so on.",
  },
  {
    value: "typed",
    label: "They type the number they were given",
    description: "From a card, bib or ticket you hand out. They type it when they register.",
  },
] as const satisfies ReadonlyArray<{ value: ReferenceMode; label: string; description: string }>;

export type ReferenceFormat = { reference_prefix: string | null; reference_digits: number | null };

export function formatReference(format: ReferenceFormat, reference: number) {
  const digits = String(reference).padStart(format.reference_digits ?? 0, "0");

  return format.reference_prefix ? `${format.reference_prefix}-${digits}` : digits;
}

// Reads what a person types: case, spaces, the dash and leading zeros don't matter, so SW-0142, sw 142 and 142 are
// all 142 in an SW event. Another prefix, or anything that isn't a number in range, reads as null.
export function parseReference(prefix: string | null, text: string) {
  let rest = text.replace(/\s/g, "").toUpperCase();

  if (prefix && rest.startsWith(prefix)) {
    rest = rest.slice(prefix.length).replace(/^-/, "");
  }

  if (!/^\d{1,12}$/.test(rest)) {
    return null;
  }

  const reference = Number(rest);

  return reference >= 1 && reference <= MAX_REFERENCE ? reference : null;
}
