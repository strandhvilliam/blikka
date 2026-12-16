import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type * as ExifReader from "exifreader";

let exifReaderPromise: Promise<typeof ExifReader> | undefined;

const loadExifReader = (): Effect.Effect<typeof ExifReader> =>
  Effect.promise(() => (exifReaderPromise ??= import("exifreader")));

export const MAX_PHOTO_BYTES = 100 * 1024 * 1024;

const PREFIX_BYTES = 131_072;
const JPEG_EXTENDED_PREFIX_BYTES = 262_144;
const SUFFIX_BYTES = 65_536;

export type AllowedContentType = "image/jpeg" | "image/png" | "image/webp" | "image/heic" | "image/heif";

const CONTENT_TYPES = new Set<string>(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

const EXTENSION_CONTENT_TYPES = new Map<string, AllowedContentType>([
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["webp", "image/webp"],
  ["heic", "image/heic"],
  ["heif", "image/heif"],
]);

export const resolveContentType = (file: Pick<File, "type" | "name">): AllowedContentType | null => {
  const normalized = file.type.toLowerCase().trim();

  if (normalized === "image/jpg") {
    return "image/jpeg";
  }

  if (CONTENT_TYPES.has(normalized)) {
    // SAFETY: CONTENT_TYPES contains only the exact AllowedContentType string literals.
    return normalized as AllowedContentType;
  }

  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";

  return EXTENSION_CONTENT_TYPES.get(extension) ?? null;
};

export const ClientPhotoExifSchema = Schema.Struct({
  camera: Schema.NullOr(Schema.String),
  lens: Schema.NullOr(Schema.String),
  focalLength: Schema.NullOr(Schema.Number),
  focalLength35mm: Schema.NullOr(Schema.Number),
  aperture: Schema.NullOr(Schema.Number),
  shutterSpeed: Schema.NullOr(Schema.String),
  iso: Schema.NullOr(Schema.Number),
  capturedAt: Schema.NullOr(Schema.Number),
  width: Schema.NullOr(Schema.Number),
  height: Schema.NullOr(Schema.Number),
});

export type ClientPhotoExif = typeof ClientPhotoExifSchema.Type;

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

export const parseClientExifTimestamp = (raw: string, offset: string | null, subSec?: string | null): number | null => {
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
      const instant = Date.UTC(year, month - 1, day, hour, minute, second, ms);

      return Number.isNaN(instant) ? null : instant;
    }

    const offsetMatch = EXIF_OFFSET_RE.exec(trimmedOffset);

    if (offsetMatch) {
      const sign = offsetMatch[1] === "-" ? -1 : 1;
      const offsetMinutes = sign * (Number(offsetMatch[2]) * 60 + Number(offsetMatch[3]));
      const instant = Date.UTC(year, month - 1, day, hour, minute, second, ms) - offsetMinutes * 60_000;

      return Number.isNaN(instant) ? null : instant;
    }
  }

  const localDate = new Date(year, month - 1, day, hour, minute, second, ms);

  return Number.isNaN(localDate.getTime()) ? null : localDate.getTime();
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

const extractEmbeddedTiff = (bytes: Uint8Array): Uint8Array | null => {
  for (let index = 0; index + 10 <= bytes.byteLength; index++) {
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

      return bytes.subarray(start, Math.min(bytes.byteLength, start + length));
    }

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

      return bytes.subarray(start, Math.min(bytes.byteLength, start + length));
    }
  }

  return null;
};

const hasCameraExif = (exif: ClientPhotoExif | null): boolean =>
  exif !== null &&
  (exif.camera !== null ||
    exif.capturedAt !== null ||
    exif.focalLength !== null ||
    exif.aperture !== null ||
    exif.shutterSpeed !== null ||
    exif.iso !== null);

const mergeClientExif = (primary: ClientPhotoExif | null, fallback: ClientPhotoExif | null): ClientPhotoExif | null => {
  if (primary === null) {
    return fallback;
  }

  if (fallback === null) {
    return primary;
  }

  return {
    camera: primary.camera ?? fallback.camera,
    lens: primary.lens ?? fallback.lens,
    focalLength: primary.focalLength ?? fallback.focalLength,
    focalLength35mm: primary.focalLength35mm ?? fallback.focalLength35mm,
    aperture: primary.aperture ?? fallback.aperture,
    shutterSpeed: primary.shutterSpeed ?? fallback.shutterSpeed,
    iso: primary.iso ?? fallback.iso,
    capturedAt: primary.capturedAt ?? fallback.capturedAt,
    width: primary.width ?? fallback.width,
    height: primary.height ?? fallback.height,
  };
};

const parseExifSlice = (reader: typeof ExifReader, bytes: Uint8Array): ClientPhotoExif | null => {
  let tags: ExifReader.ExpandedTags;

  try {
    tags = reader.load(bytes, {
      expanded: true,
      computed: true,
      includeTags: { exif: true, file: true, png: true, riff: true },
      excludeTags: { gps: true, xmp: true, icc: true, iptc: true, thumbnail: true },
    });
  } catch {
    return null;
  }

  const exif = tags.exif;
  const camera = combineCamera(cleanText(exif?.Make?.description), cleanText(exif?.Model?.description));
  const lens = cleanText(exif?.LensModel?.description);
  const focalLength = rationalNumber(exif?.FocalLength);
  const focalLength35mm = firstInt(exif?.FocalLengthIn35mmFilm?.value);
  const aperture = rationalNumber(exif?.FNumber) ?? parsedDecimal(exif?.ApertureValue?.description);
  const shutterSpeed = cleanText(exif?.ExposureTime?.description) ?? cleanText(exif?.ShutterSpeedValue?.description);
  const iso = firstInt(exif?.ISOSpeedRatings?.value) ?? firstInt(exif?.RecommendedExposureIndex?.value);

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

  let capturedAt: number | null = null;

  for (const candidate of dateCandidates) {
    if (candidate.raw !== null) {
      const parsed = parseClientExifTimestamp(candidate.raw, candidate.offset, candidate.subSec);

      if (parsed !== null) {
        capturedAt = parsed;
        break;
      }
    }
  }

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

  return {
    camera,
    lens,
    focalLength,
    focalLength35mm,
    aperture,
    shutterSpeed,
    iso,
    capturedAt,
    width: rotated ? rawHeight : rawWidth,
    height: rotated ? rawWidth : rawHeight,
  };
};

const readSliceBytes = (file: Blob, start: number, end: number): Effect.Effect<Uint8Array> =>
  Effect.promise(() => file.slice(start, end).arrayBuffer()).pipe(Effect.map((buffer) => new Uint8Array(buffer)));

// Reads only bounded header/tail slices (128 KB prefix + optional 64 KB tail or 256 KB JPEG extension)
// so selecting 24 x 30 MB photos never loads 720 MB into browser RAM.
export const readPhotoExif = Effect.fn("exif.readPhotoExif")(function* (
  file: File,
): Effect.fn.Return<ClientPhotoExif | null> {
  if (file.size <= 0) {
    return null;
  }

  const [reader, prefix] = yield* Effect.all(
    [loadExifReader(), readSliceBytes(file, 0, Math.min(file.size, PREFIX_BYTES))],
    { concurrency: "unbounded" },
  );

  let exif = parseExifSlice(reader, prefix);

  if (!hasCameraExif(exif) && file.size > PREFIX_BYTES) {
    const isJpeg = prefix.byteLength >= 3 && prefix[0] === 0xff && prefix[1] === 0xd8 && prefix[2] === 0xff;

    const fallbackSlice = isJpeg
      ? yield* readSliceBytes(file, PREFIX_BYTES, Math.min(file.size, PREFIX_BYTES + JPEG_EXTENDED_PREFIX_BYTES))
      : yield* readSliceBytes(file, Math.max(0, file.size - SUFFIX_BYTES), file.size);

    const tiff = extractEmbeddedTiff(fallbackSlice);

    if (tiff !== null) {
      exif = mergeClientExif(exif, parseExifSlice(reader, tiff));
    }
  }

  return exif;
});
