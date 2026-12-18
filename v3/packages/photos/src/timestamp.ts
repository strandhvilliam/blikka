const EXIF_DATE_RE = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?$/i;
const EXIF_OFFSET_RE = /^([+-])(\d{2}):?(\d{2})$/;

const parseSubSecMs = (raw: string | null | undefined): number => {
  if (!raw) {
    return 0;
  }

  const digits = raw.replace(/\D/g, "");

  return digits.length === 0 ? 0 : Number(digits.slice(0, 3).padEnd(3, "0"));
};

const wallClockOffsetMs = (utcMs: number, timeZone: string): number => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(utcMs));

  const valueOf = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value ?? 0);

  const zonedAsUtc = Date.UTC(
    valueOf("year"),
    valueOf("month") - 1,
    valueOf("day"),
    valueOf("hour"),
    valueOf("minute"),
    valueOf("second"),
  );

  return zonedAsUtc - utcMs;
};

const resolveOffsetMs = (offsetText: string): number | null => {
  const trimmed = offsetText.trim().toUpperCase();

  if (trimmed === "Z") {
    return 0;
  }

  const match = EXIF_OFFSET_RE.exec(trimmed);

  if (!match) {
    return null;
  }

  const sign = match[1] === "-" ? -1 : 1;

  return sign * (Number(match[2]) * 60 + Number(match[3])) * 60_000;
};

export const parseExifTimestamp = (
  raw: string,
  offset: string | null,
  timeZone: string,
  subSec?: string | null,
): string | null => {
  const match = EXIF_DATE_RE.exec(raw.trim());

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const ms = parseSubSecMs(match[7] ?? subSec);
  const inlineZone = match[8] ?? null;

  if (year < 1970 || month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }

  const resolvedOffset = inlineZone ?? offset;

  if (resolvedOffset !== null) {
    const offsetMs = resolveOffsetMs(resolvedOffset);

    if (offsetMs !== null) {
      const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second, ms) - offsetMs);

      return Number.isNaN(date.getTime()) ? null : date.toISOString();
    }
  }

  const wallUtc = Date.UTC(year, month - 1, day, hour, minute, second);

  try {
    // Two passes settle DST transitions cleanly when the camera only writes local wall time.
    const firstPass = wallUtc - wallClockOffsetMs(wallUtc, timeZone);
    const secondPass = wallUtc - wallClockOffsetMs(firstPass, timeZone);
    const date = new Date(secondPass + ms);

    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  } catch {
    return null;
  }
};
