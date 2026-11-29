import { MAX_REFERENCE } from "@/lib/reference.ts";

export type EventNumberSearch = { number?: number };

export const parseEventNumberSearch = (
  search: Record<string, string | number | boolean | null | undefined>,
): EventNumberSearch => {
  const number = Number(search.number);
  const valid = Number.isInteger(number) && number >= 1 && number <= MAX_REFERENCE;

  return valid ? { number } : {};
};
