import * as ExifReader from "exifreader";
import type { PhotoExif } from "./schemas.ts";

export type DetectedImageType = "image/jpeg" | "image/png" | "image/webp" | "image/heic";

const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "mif1", "msf1", "heim", "heis", "hevm", "hevs"]);

const readAscii = (bytes: Uint8Array, offset: number, length: number): string => {
  let out = "";

  for (let index = 0; index < length; index++) {
    out += String.fromCharCode(bytes[offset + index] ?? 0);
  }

  return out;
};

const isTiffHeader = (bytes: Uint8Array, offset: number): boolean => {
  if (offset + 4 > bytes.byteLength) {
    return false;
  }

  const bigEndian =
    bytes[offset] === 0x4d && bytes[offset + 1] === 0x4d && bytes[offset + 2] === 0x00 && bytes[offset + 3] === 0x2a;

  const littleEndian =
    bytes[offset] === 0x49 && bytes[offset + 1] === 0x49 && bytes[offset + 2] === 0x2a && bytes[offset + 3] === 0x00;

  return bigEndian || littleEndian;
};

// Scans a partial buffer (a PNG/WebP/HEIC tail slice or an extended JPEG header) for a raw TIFF EXIF payload.
export const extractEmbeddedTiff = (bytes: Uint8Array): Uint8Array | null => {
  for (let index = 0; index + 10 <= bytes.byteLength; index++) {
    // Standard "Exif\0\0" + TIFF header (JPEG APP1, HEIC Exif item, WebP EXIF with prefix)
    if (
      bytes[index] === 0x45 &&
      bytes[index + 1] === 0x78 &&
      bytes[index + 2] === 0x69 &&
      bytes[index + 3] === 0x66 &&
      bytes[index + 4] === 0x00 &&
      bytes[index + 5] === 0x00 &&
      isTiffHeader(bytes, index + 6)
    ) {
      return bytes.subarray(index + 6);
    }

    // PNG "eXIf" chunk: [4-byte big-endian length]["eXIf"][TIFF bytes]
    if (
      index >= 4 &&
      bytes[index] === 0x65 &&
      bytes[index + 1] === 0x58 &&
      bytes[index + 2] === 0x49 &&
      bytes[index + 3] === 0x66 &&
      isTiffHeader(bytes, index + 4)
    ) {
      const view = new DataView(bytes.buffer, bytes.byteOffset + index - 4, 4);
      const length = view.getUint32(0, false);
      const start = index + 4;
      const end = Math.min(bytes.byteLength, start + length);

      return bytes.subarray(start, end);
    }

    // WebP "EXIF" chunk: ["EXIF"][4-byte little-endian length][TIFF bytes]
    if (
      bytes[index] === 0x45 &&
      bytes[index + 1] === 0x58 &&
      bytes[index + 2] === 0x49 &&
      bytes[index + 3] === 0x46 &&
      index + 12 <= bytes.byteLength &&
      isTiffHeader(bytes, index + 8)
    ) {
      const view = new DataView(bytes.buffer, bytes.byteOffset + index + 4, 4);
      const length = view.getUint32(0, true);
      const start = index + 8;
      const end = Math.min(bytes.byteLength, start + length);

      return bytes.subarray(start, end);
    }
  }

  return null;
};

export const detectImageType = (bytes: Uint8Array): DetectedImageType | null => {
  if (bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  if (bytes.byteLength >= 12 && readAscii(bytes, 0, 4) === "RIFF" && readAscii(bytes, 8, 4) === "WEBP") {
    return "image/webp";
  }

  if (bytes.byteLength >= 12 && readAscii(bytes, 4, 4) === "ftyp") {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const boxSize = Math.min(view.getUint32(0, false), bytes.byteLength);
    const majorBrand = readAscii(bytes, 8, 4);

    if (HEIC_BRANDS.has(majorBrand)) {
      return "image/heic";
    }

    for (let offset = 16; offset + 4 <= boxSize; offset += 4) {
      if (HEIC_BRANDS.has(readAscii(bytes, offset, 4))) {
        return "image/heic";
      }
    }
  }

  return null;
};

const EXIF_DATE_RE = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?$/i;
const EXIF_OFFSET_RE = /^([+-])(\d{2}):?(\d{2})$/;

const parseSubSecMs = (raw: string | null | undefined): number => {
  if (!raw) {
    return 0;
  }

  const digits = raw.replace(/\D/g, "");

  if (digits.length === 0) {
    return 0;
  }

  return Number(digits.slice(0, 3).padEnd(3, "0"));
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
    const trimmedOffset = resolvedOffset.trim().toUpperCase();

    if (trimmedOffset === "Z") {
      const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second, ms));

      return Number.isNaN(date.getTime()) ? null : date.toISOString();
    }

    const offsetMatch = EXIF_OFFSET_RE.exec(trimmedOffset);

    if (offsetMatch) {
      const sign = offsetMatch[1] === "-" ? -1 : 1;
      const offsetMinutes = sign * (Number(offsetMatch[2]) * 60 + Number(offsetMatch[3]));
      const instant = Date.UTC(year, month - 1, day, hour, minute, second, ms) - offsetMinutes * 60_000;
      const date = new Date(instant);

      return Number.isNaN(date.getTime()) ? null : date.toISOString();
    }
  }

  const wallUtc = Date.UTC(year, month - 1, day, hour, minute, second);

  try {
    const firstPass = wallUtc - wallClockOffsetMs(wallUtc, timeZone);
    const secondPass = wallUtc - wallClockOffsetMs(firstPass, timeZone);
    const date = new Date(secondPass + ms);

    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  } catch {
    return null;
  }
};

const cleanText = (value: string | undefined): string | null => {
  if (value === undefined) {
    return null;
  }

  const trimmed = value.replaceAll("\0", "").trim();

  return trimmed.length > 0 ? trimmed : null;
};

const combineCamera = (make: string | null, model: string | null): string | null => {
  if (make === null) {
    return model;
  }

  if (model === null) {
    return make;
  }

  if (model.toLowerCase().startsWith(make.toLowerCase())) {
    return model;
  }

  return `${make} ${model}`;
};

const rationalNumber = (
  tag: { readonly computed?: number | null | undefined; readonly value: readonly [number, number] } | undefined,
): number | null => {
  if (tag === undefined) {
    return null;
  }

  if (tag.computed !== undefined && tag.computed !== null && Number.isFinite(tag.computed)) {
    return Math.round(tag.computed * 100) / 100;
  }

  const [numerator, denominator] = tag.value;

  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return null;
  }

  return Math.round((numerator / denominator) * 100) / 100;
};

const parsedDecimal = (value: string | undefined): number | null => {
  const text = cleanText(value);

  if (text === null) {
    return null;
  }

  const num = Number(text.replace(/^f\//i, ""));

  return Number.isFinite(num) ? Math.round(num * 100) / 100 : null;
};

const firstInt = (value: number | ReadonlyArray<number> | undefined): number | null => {
  if (value === undefined) {
    return null;
  }

  const num = Array.isArray(value) ? value[0] : value;

  return num !== undefined && Number.isFinite(num) ? Math.round(num) : null;
};

const hasAnyExifValue = (exif: PhotoExif): boolean =>
  exif.camera !== null ||
  exif.make !== null ||
  exif.model !== null ||
  exif.lens !== null ||
  exif.focal_length !== null ||
  exif.focal_length_35mm !== null ||
  exif.aperture !== null ||
  exif.shutter_speed !== null ||
  exif.iso !== null ||
  exif.exposure_bias !== null ||
  exif.flash !== null ||
  exif.white_balance !== null ||
  exif.taken_at !== null ||
  exif.raw_taken_at !== null ||
  exif.software !== null ||
  exif.width !== null ||
  exif.height !== null ||
  exif.orientation !== null;

export const hasCameraExif = (exif: PhotoExif | null): boolean =>
  exif !== null &&
  (exif.camera !== null ||
    exif.taken_at !== null ||
    exif.raw_taken_at !== null ||
    exif.focal_length !== null ||
    exif.aperture !== null ||
    exif.shutter_speed !== null ||
    exif.iso !== null);

export const extractExif = (bytes: Uint8Array, timeZone: string): PhotoExif | null => {
  let tags: ExifReader.ExpandedTags;

  try {
    tags = ExifReader.load(bytes, {
      expanded: true,
      computed: true,
      includeTags: { exif: true, file: true, png: true, riff: true },
      excludeTags: { gps: true, xmp: true, icc: true, iptc: true, thumbnail: true },
    });
  } catch {
    return null;
  }

  const exif = tags.exif;
  const make = cleanText(exif?.Make?.description);
  const model = cleanText(exif?.Model?.description);
  const camera = combineCamera(make, model);
  const lens = cleanText(exif?.LensModel?.description);
  const focalLength = rationalNumber(exif?.FocalLength);
  const focalLength35mm = firstInt(exif?.FocalLengthIn35mmFilm?.value);
  const aperture = rationalNumber(exif?.FNumber) ?? parsedDecimal(exif?.ApertureValue?.description);
  const shutterSpeed = cleanText(exif?.ExposureTime?.description) ?? cleanText(exif?.ShutterSpeedValue?.description);
  const iso = firstInt(exif?.ISOSpeedRatings?.value) ?? firstInt(exif?.RecommendedExposureIndex?.value);
  const exposureBias = rationalNumber(exif?.ExposureBiasValue);
  const flash = cleanText(exif?.Flash?.description);
  const whiteBalance = cleanText(exif?.WhiteBalance?.description);

  const dateCandidates: ReadonlyArray<{
    readonly raw: string | null;
    readonly offset: string | null;
    readonly subSec: string | null;
  }> = [
    {
      raw: cleanText(exif?.DateTimeOriginal?.description),
      offset: cleanText(exif?.OffsetTimeOriginal?.description),
      subSec: cleanText(exif?.SubSecTimeOriginal?.description),
    },
    {
      raw: cleanText(exif?.DateTimeDigitized?.description),
      offset: cleanText(exif?.OffsetTimeDigitized?.description),
      subSec: cleanText(exif?.SubSecTimeDigitized?.description),
    },
    {
      raw: cleanText(exif?.DateTime?.description),
      offset: cleanText(exif?.OffsetTime?.description),
      subSec: cleanText(exif?.SubSecTime?.description),
    },
  ];

  let rawTakenAt: string | null = null;
  let takenAt: string | null = null;

  for (const candidate of dateCandidates) {
    if (candidate.raw !== null) {
      rawTakenAt ??= candidate.raw;

      const parsed = parseExifTimestamp(candidate.raw, candidate.offset, timeZone, candidate.subSec);

      if (parsed !== null) {
        rawTakenAt = candidate.raw;
        takenAt = parsed;
        break;
      }
    }
  }

  const software = cleanText(exif?.Software?.description);
  const orientation = firstInt(exif?.Orientation?.value);

  const rawWidth =
    firstInt(tags.file?.["Image Width"]?.value) ??
    firstInt(tags.pngFile?.["Image Width"]?.value) ??
    firstInt(tags.riff?.ImageWidth?.value) ??
    firstInt(exif?.PixelXDimension?.value);

  const rawHeight =
    firstInt(tags.file?.["Image Height"]?.value) ??
    firstInt(tags.pngFile?.["Image Height"]?.value) ??
    firstInt(tags.riff?.ImageHeight?.value) ??
    firstInt(exif?.PixelYDimension?.value);

  const rotated = orientation !== null && orientation >= 5 && orientation <= 8;
  const width = rotated ? rawHeight : rawWidth;
  const height = rotated ? rawWidth : rawHeight;

  const result: PhotoExif = {
    camera,
    make,
    model,
    lens,
    focal_length: focalLength,
    focal_length_35mm: focalLength35mm,
    aperture,
    shutter_speed: shutterSpeed,
    iso,
    exposure_bias: exposureBias,
    flash,
    white_balance: whiteBalance,
    taken_at: takenAt,
    raw_taken_at: rawTakenAt,
    software,
    width,
    height,
    orientation,
  };

  return hasAnyExifValue(result) ? result : null;
};

export const mergeExif = (primary: PhotoExif | null, fallback: PhotoExif | null): PhotoExif | null => {
  if (primary === null) {
    return fallback;
  }

  if (fallback === null) {
    return primary;
  }

  return {
    camera: primary.camera ?? fallback.camera,
    make: primary.make ?? fallback.make,
    model: primary.model ?? fallback.model,
    lens: primary.lens ?? fallback.lens,
    focal_length: primary.focal_length ?? fallback.focal_length,
    focal_length_35mm: primary.focal_length_35mm ?? fallback.focal_length_35mm,
    aperture: primary.aperture ?? fallback.aperture,
    shutter_speed: primary.shutter_speed ?? fallback.shutter_speed,
    iso: primary.iso ?? fallback.iso,
    exposure_bias: primary.exposure_bias ?? fallback.exposure_bias,
    flash: primary.flash ?? fallback.flash,
    white_balance: primary.white_balance ?? fallback.white_balance,
    taken_at: primary.taken_at ?? fallback.taken_at,
    raw_taken_at: primary.raw_taken_at ?? fallback.raw_taken_at,
    software: primary.software ?? fallback.software,
    width: primary.width ?? fallback.width,
    height: primary.height ?? fallback.height,
    orientation: primary.orientation ?? fallback.orientation,
  };
};
