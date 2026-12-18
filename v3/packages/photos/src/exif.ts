import * as Effect from "effect/Effect";
import * as ExifReader from "exifreader";
import { computeHeaderFingerprint, detectImageType, extractEmbeddedTiff } from "./binary.ts";
import {
  AllowedContentType,
  DetectedImageType,
  hasCameraExif,
  JPEG_EXTENDED_PREFIX_BYTES,
  MAX_PHOTO_BYTES,
  PhotoExif,
  PREFIX_BYTES,
  SUFFIX_BYTES,
} from "./exifSchema.ts";
import { parseExifTimestamp } from "./timestamp.ts";

export {
  AllowedContentType,
  computeHeaderFingerprint,
  DetectedImageType,
  detectImageType,
  extractEmbeddedTiff,
  hasCameraExif,
  JPEG_EXTENDED_PREFIX_BYTES,
  MAX_PHOTO_BYTES,
  parseExifTimestamp,
  PhotoExif,
  PREFIX_BYTES,
  SUFFIX_BYTES,
};

const UINT16_MAX = 65_535;
const UINT32_MAX = 0xffffffff;

const PLACEHOLDER_LABELS = new Set(["unknown", "undefined"]);

const METERING_LABELS: ReadonlyMap<string, string> = new Map([
  ["CenterWeightedAverage", "Center-weighted average"],
  ["MultiSpot", "Multi-spot"],
]);

const cleanText = (value: string | undefined): string | null => {
  if (value === undefined) {
    return null;
  }

  const trimmed = value.replaceAll("\0", "").trim();

  return trimmed.length > 0 ? trimmed : null;
};

const cleanLabel = (value: string | undefined): string | null => {
  const text = cleanText(value);

  if (text === null || PLACEHOLDER_LABELS.has(text.toLowerCase())) {
    return null;
  }

  return text;
};

const cleanShutterSpeed = (value: string | undefined): string | null => {
  const text = cleanText(value);

  if (text === null || text === "0" || text.startsWith("0/")) {
    return null;
  }

  return text;
};

const normalizeMeteringMode = (value: string | undefined): string | null => {
  const label = cleanLabel(value);

  if (label === null) {
    return null;
  }

  return METERING_LABELS.get(label) ?? label;
};

const combineCamera = (make: string | null, model: string | null): string | null => {
  if (make === null) {
    return model;
  }

  if (model === null) {
    return make;
  }

  return model.toLowerCase().startsWith(make.toLowerCase()) ? model : `${make} ${model}`;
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

const positiveNumber = (value: number | null): number | null => (value !== null && value > 0 ? value : null);

const firstInt = (value: number | ReadonlyArray<number> | undefined): number | null => {
  if (value === undefined) {
    return null;
  }

  const num = Array.isArray(value) ? value[0] : value;

  return num !== undefined && Number.isFinite(num) ? Math.round(num) : null;
};

const positiveInt = (value: number | ReadonlyArray<number> | undefined): number | null => {
  const num = firstInt(value);

  return num !== null && num > 0 ? num : null;
};

const hasAnyExifValue = (exif: PhotoExif): boolean =>
  Object.values(exif).some((value) => value !== null && value !== undefined);

const detectXmpEdited = (xmp: ExifReader.ExpandedTags["xmp"]): boolean | null => {
  if (!xmp) {
    return null;
  }

  if (cleanText(xmp["AlreadyApplied"]?.description)?.toLowerCase() === "true") {
    return true;
  }

  const history = xmp["History"];

  if (history !== undefined) {
    if ((Array.isArray(history.value) && history.value.length > 0) || cleanText(history.description) !== null) {
      return true;
    }
  }

  return null;
};

const extractIso = (exif: ExifReader.ExpandedTags["exif"]): number | null => {
  const ratings = positiveInt(exif?.ISOSpeedRatings?.value);
  const rei = positiveInt(exif?.RecommendedExposureIndex?.value);
  const isoSpeed = positiveInt(exif?.ISOSpeed?.value);
  const sos = positiveInt(exif?.StandardOutputSensitivity?.value);
  const extended = rei ?? isoSpeed ?? sos;

  // ISOSpeedRatings is a 16-bit unsigned short capped at 65535; prefer 32-bit EXIF 2.3 tags above that ceiling.
  if (ratings === UINT16_MAX && extended !== null && extended > UINT16_MAX) {
    return extended;
  }

  return ratings ?? extended;
};

const extractFocalLength35mm = (
  exif: ExifReader.ExpandedTags["exif"],
  composite: ExifReader.ExpandedTags["composite"],
): number | null => {
  const direct = positiveInt(exif?.FocalLengthIn35mmFilm?.value);

  if (direct !== null) {
    return direct;
  }

  const computed = composite?.FocalLength35efl?.value;

  return computed !== undefined && Number.isFinite(computed) && computed > 0 ? Math.round(computed) : null;
};

const extractFlashFired = (exif: ExifReader.ExpandedTags["exif"]): boolean | null => {
  const raw = firstInt(exif?.Flash?.value);

  if (raw === null) {
    return null;
  }

  // 0x20 means "No flash function" on the camera.
  if (raw === 0x20) {
    return false;
  }

  return (raw & 1) === 1;
};

const extractSubjectDistanceMeters = (exif: ExifReader.ExpandedTags["exif"]): number | null => {
  const tag = exif?.SubjectDistance;

  if (tag === undefined) {
    return null;
  }

  const [numerator, denominator] = tag.value;

  // Per EXIF spec, numerator 0 = unknown and 0xffffffff = infinity.
  if (
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator) ||
    numerator <= 0 ||
    numerator === UINT32_MAX ||
    denominator <= 0
  ) {
    return null;
  }

  return Math.round((numerator / denominator) * 100) / 100;
};

const extractDigitalZoomRatio = (exif: ExifReader.ExpandedTags["exif"]): number | null => {
  const ratio = rationalNumber(exif?.DigitalZoomRatio);

  return ratio !== null && ratio > 1 ? ratio : null;
};

const extractColorSpace = (tags: ExifReader.ExpandedTags): string | null => {
  const iccDescription = cleanText(tags.icc?.["ICC Description"]?.description);

  if (iccDescription !== null) {
    return iccDescription;
  }

  if (tags.exif?.ColorSpace?.value === 1) {
    return "sRGB";
  }

  const interop = cleanText(tags.exif?.InteroperabilityIndex?.description);

  if (interop === "R03") {
    return "Adobe RGB";
  }

  if (interop === "R98") {
    return "sRGB";
  }

  return null;
};

type LensMetadata = {
  readonly lens: string | null;
  readonly lensMake: string | null;
  readonly lensSpec: string | null;
  readonly lensSerialNumber: string | null;
};

const extractLens = (tags: ExifReader.ExpandedTags): LensMetadata => {
  const exif = tags.exif;
  const lensMake = cleanText(exif?.LensMake?.description);
  const lensSpec = cleanText(exif?.LensSpecification?.description);

  const lens =
    cleanText(exif?.LensModel?.description) ??
    cleanText(tags.makerNotes?.LensModel?.description) ??
    cleanText(tags.xmp?.["Lens"]?.description) ??
    cleanText(exif?.Lens?.description) ??
    lensSpec;

  const lensSerialNumber =
    cleanText(exif?.LensSerialNumber?.description) ?? cleanText(tags.xmp?.["LensSerialNumber"]?.description);

  return { lens, lensMake, lensSpec, lensSerialNumber };
};

type DimensionMetadata = {
  readonly width: number | null;
  readonly height: number | null;
  readonly exifWidth: number | null;
  readonly exifHeight: number | null;
  readonly orientation: number | null;
  readonly bitDepth: number | null;
};

const extractDimensions = (tags: ExifReader.ExpandedTags): DimensionMetadata => {
  const exif = tags.exif;
  const orientation = firstInt(exif?.Orientation?.value);

  const rawFileWidth =
    positiveInt(tags.file?.["Image Width"]?.value) ??
    positiveInt(tags.pngFile?.["Image Width"]?.value) ??
    positiveInt(tags.riff?.ImageWidth?.value);

  const rawFileHeight =
    positiveInt(tags.file?.["Image Height"]?.value) ??
    positiveInt(tags.pngFile?.["Image Height"]?.value) ??
    positiveInt(tags.riff?.ImageHeight?.value);

  const rawExifWidth = positiveInt(exif?.PixelXDimension?.value);
  const rawExifHeight = positiveInt(exif?.PixelYDimension?.value);

  const exifRotated = orientation !== null && orientation >= 5 && orientation <= 8;
  const containerRotation = tags.file?.Rotation?.value;

  // HEIC/AVIF files carry display rotation in the ISO-BMFF irot box rather than EXIF Orientation.
  const fileRotated =
    containerRotation !== undefined ? containerRotation === 90 || containerRotation === 270 : exifRotated;

  const exifWidth = exifRotated ? rawExifHeight : rawExifWidth;
  const exifHeight = exifRotated ? rawExifWidth : rawExifHeight;
  const fileWidth = fileRotated ? rawFileHeight : rawFileWidth;
  const fileHeight = fileRotated ? rawFileWidth : rawFileHeight;

  const bitDepth =
    positiveInt(tags.file?.["Bits Per Sample"]?.value) ?? positiveInt(tags.pngFile?.["Bit Depth"]?.value);

  return {
    width: fileWidth ?? exifWidth,
    height: fileHeight ?? exifHeight,
    exifWidth,
    exifHeight,
    orientation,
    bitDepth,
  };
};

type CreditMetadata = {
  readonly artist: string | null;
  readonly copyright: string | null;
  readonly description: string | null;
};

const iptcText = (
  tag: { readonly description: string } | Array<{ readonly description: string }> | undefined,
): string | null => {
  if (tag === undefined) {
    return null;
  }

  if (!Array.isArray(tag)) {
    return cleanText(tag.description);
  }

  const parts: Array<string> = [];

  for (const item of tag) {
    const text = cleanText(item.description);

    if (text !== null) {
      parts.push(text);
    }
  }

  return parts.length > 0 ? parts.join(", ") : null;
};

const extractCredits = (tags: ExifReader.ExpandedTags): CreditMetadata => {
  const exif = tags.exif;

  const artist =
    cleanText(exif?.Artist?.description) ??
    cleanText(exif?.CameraOwnerName?.description) ??
    cleanText(exif?.OwnerName?.description) ??
    iptcText(tags.iptc?.["By-line"]) ??
    cleanText(tags.xmp?.["creator"]?.description);

  const copyright =
    cleanText(exif?.Copyright?.description) ??
    iptcText(tags.iptc?.["Copyright Notice"]) ??
    cleanText(tags.xmp?.["rights"]?.description);

  const description =
    cleanText(exif?.ImageDescription?.description) ??
    iptcText(tags.iptc?.["Caption/Abstract"]) ??
    cleanText(tags.xmp?.["description"]?.description);

  return { artist, copyright, description };
};

type CaptureTimestamps = {
  readonly takenAt: string | null;
  readonly rawTakenAt: string | null;
  readonly offsetTime: string | null;
  readonly modifiedAt: string | null;
};

const pickCaptureTimestamp = (exif: ExifReader.ExpandedTags["exif"], timeZone: string): CaptureTimestamps => {
  const dateTimeRaw = cleanText(exif?.DateTime?.description);
  const dateTimeOffset = cleanText(exif?.OffsetTime?.description);
  const dateTimeSubSec = cleanText(exif?.SubSecTime?.description);

  const candidates = [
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
      raw: dateTimeRaw,
      offset: dateTimeOffset,
      subSec: dateTimeSubSec,
    },
  ];

  let rawTakenAt: string | null = null;
  let takenAt: string | null = null;
  let offsetTime: string | null = null;

  for (const candidate of candidates) {
    if (candidate.raw === null) {
      continue;
    }

    rawTakenAt ??= candidate.raw;

    const parsed = parseExifTimestamp(candidate.raw, candidate.offset, timeZone, candidate.subSec);

    if (parsed !== null) {
      rawTakenAt = candidate.raw;
      takenAt = parsed;
      offsetTime = candidate.offset;
      break;
    }
  }

  const modifiedAt =
    dateTimeRaw !== null ? parseExifTimestamp(dateTimeRaw, dateTimeOffset, timeZone, dateTimeSubSec) : null;

  return { takenAt, rawTakenAt, offsetTime, modifiedAt };
};

export const extractExif = (bytes: Uint8Array, timeZone: string): PhotoExif | null => {
  let tags: ExifReader.ExpandedTags;

  try {
    tags = ExifReader.load(bytes, {
      expanded: true,
      computed: true,
      includeTags: {
        exif: true,
        file: true,
        png: true,
        riff: true,
        composite: true,
        icc: ["ICC Description"],
        makerNotes: ["LensModel"],
        iptc: ["By-line", "Copyright Notice", "Caption/Abstract"],
        xmp: [
          "CreatorTool",
          "AlreadyApplied",
          "History",
          "DigitalSourceType",
          "Lens",
          "LensSerialNumber",
          "SerialNumber",
          "creator",
          "rights",
          "description",
        ],
      },
      excludeTags: { gps: true, thumbnail: true, xmp: ["_raw"] },
    });
  } catch {
    return null;
  }

  const exif = tags.exif;
  const make = cleanText(exif?.Make?.description);
  const model = cleanText(exif?.Model?.description) ?? cleanText(exif?.UniqueCameraModel?.description);

  const bodySerialNumber =
    cleanText(exif?.BodySerialNumber?.description) ??
    cleanText(exif?.CameraSerialNumber?.description) ??
    cleanText(exif?.SerialNumber?.description) ??
    cleanText(tags.xmp?.["SerialNumber"]?.description);

  const { lens, lensMake, lensSpec, lensSerialNumber } = extractLens(tags);
  const { takenAt, rawTakenAt, offsetTime, modifiedAt } = pickCaptureTimestamp(exif, timeZone);
  const { width, height, exifWidth, exifHeight, orientation, bitDepth } = extractDimensions(tags);
  const { artist, copyright, description } = extractCredits(tags);
  const exifTagCount = exif !== undefined ? Object.keys(exif).length : 0;

  const result: PhotoExif = {
    camera: combineCamera(make, model),
    make,
    model,
    lens,
    lens_make: lensMake,
    lens_spec: lensSpec,
    lens_serial_number: lensSerialNumber,
    body_serial_number: bodySerialNumber,
    focal_length: positiveNumber(rationalNumber(exif?.FocalLength)),
    focal_length_35mm: extractFocalLength35mm(exif, tags.composite),
    aperture: positiveNumber(rationalNumber(exif?.FNumber) ?? parsedDecimal(exif?.ApertureValue?.description)),
    max_aperture: positiveNumber(parsedDecimal(exif?.MaxApertureValue?.description)),
    shutter_speed:
      cleanShutterSpeed(exif?.ExposureTime?.description) ?? cleanShutterSpeed(exif?.ShutterSpeedValue?.description),
    iso: extractIso(exif),
    exposure_bias: rationalNumber(exif?.ExposureBiasValue),
    exposure_program: cleanLabel(exif?.ExposureProgram?.description),
    exposure_mode: cleanLabel(exif?.ExposureMode?.description),
    metering_mode: normalizeMeteringMode(exif?.MeteringMode?.description),
    flash: cleanLabel(exif?.Flash?.description),
    flash_fired: extractFlashFired(exif),
    white_balance: cleanLabel(exif?.WhiteBalance?.description),
    light_source: cleanLabel(exif?.LightSource?.description),
    subject_distance_m: extractSubjectDistanceMeters(exif),
    subject_distance_range: cleanLabel(exif?.SubjectDistanceRange?.description),
    digital_zoom_ratio: extractDigitalZoomRatio(exif),
    color_space: extractColorSpace(tags),
    bit_depth: bitDepth,
    scene_capture_type: cleanLabel(exif?.SceneCaptureType?.description),
    custom_rendered: cleanLabel(exif?.CustomRendered?.description),
    composite_image: cleanLabel(exif?.CompositeImage?.description),
    contrast: cleanLabel(exif?.Contrast?.description),
    saturation: cleanLabel(exif?.Saturation?.description),
    sharpness: cleanLabel(exif?.Sharpness?.description),
    gain_control: cleanLabel(exif?.GainControl?.description),
    taken_at: takenAt,
    raw_taken_at: rawTakenAt,
    offset_time: offsetTime,
    modified_at: modifiedAt,
    software: cleanText(exif?.Software?.description) ?? cleanText(exif?.ProcessingSoftware?.description),
    xmp_creator_tool: cleanText(tags.xmp?.["CreatorTool"]?.description),
    xmp_edited: detectXmpEdited(tags.xmp),
    digital_source_type: cleanText(tags.xmp?.["DigitalSourceType"]?.description),
    artist,
    copyright,
    description,
    width,
    height,
    exif_width: exifWidth,
    exif_height: exifHeight,
    orientation,
    exif_tag_count: exifTagCount > 0 ? exifTagCount : null,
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

  const primaryTagCount = primary.exif_tag_count ?? null;
  const fallbackTagCount = fallback.exif_tag_count ?? null;

  const mergedTagCount =
    primaryTagCount !== null && fallbackTagCount !== null
      ? Math.max(primaryTagCount, fallbackTagCount)
      : (primaryTagCount ?? fallbackTagCount);

  return {
    camera: primary.camera ?? fallback.camera,
    make: primary.make ?? fallback.make,
    model: primary.model ?? fallback.model,
    lens: primary.lens ?? fallback.lens,
    lens_make: primary.lens_make ?? fallback.lens_make ?? null,
    lens_spec: primary.lens_spec ?? fallback.lens_spec ?? null,
    lens_serial_number: primary.lens_serial_number ?? fallback.lens_serial_number ?? null,
    body_serial_number: primary.body_serial_number ?? fallback.body_serial_number ?? null,
    focal_length: primary.focal_length ?? fallback.focal_length,
    focal_length_35mm: primary.focal_length_35mm ?? fallback.focal_length_35mm,
    aperture: primary.aperture ?? fallback.aperture,
    max_aperture: primary.max_aperture ?? fallback.max_aperture ?? null,
    shutter_speed: primary.shutter_speed ?? fallback.shutter_speed,
    iso: primary.iso ?? fallback.iso,
    exposure_bias: primary.exposure_bias ?? fallback.exposure_bias,
    exposure_program: primary.exposure_program ?? fallback.exposure_program ?? null,
    exposure_mode: primary.exposure_mode ?? fallback.exposure_mode ?? null,
    metering_mode: primary.metering_mode ?? fallback.metering_mode ?? null,
    flash: primary.flash ?? fallback.flash,
    flash_fired: primary.flash_fired ?? fallback.flash_fired ?? null,
    white_balance: primary.white_balance ?? fallback.white_balance,
    light_source: primary.light_source ?? fallback.light_source ?? null,
    subject_distance_m: primary.subject_distance_m ?? fallback.subject_distance_m ?? null,
    subject_distance_range: primary.subject_distance_range ?? fallback.subject_distance_range ?? null,
    digital_zoom_ratio: primary.digital_zoom_ratio ?? fallback.digital_zoom_ratio ?? null,
    color_space: primary.color_space ?? fallback.color_space ?? null,
    bit_depth: primary.bit_depth ?? fallback.bit_depth ?? null,
    scene_capture_type: primary.scene_capture_type ?? fallback.scene_capture_type ?? null,
    custom_rendered: primary.custom_rendered ?? fallback.custom_rendered ?? null,
    composite_image: primary.composite_image ?? fallback.composite_image ?? null,
    contrast: primary.contrast ?? fallback.contrast ?? null,
    saturation: primary.saturation ?? fallback.saturation ?? null,
    sharpness: primary.sharpness ?? fallback.sharpness ?? null,
    gain_control: primary.gain_control ?? fallback.gain_control ?? null,
    taken_at: primary.taken_at ?? fallback.taken_at,
    raw_taken_at: primary.raw_taken_at ?? fallback.raw_taken_at,
    offset_time: primary.offset_time ?? fallback.offset_time ?? null,
    modified_at: primary.modified_at ?? fallback.modified_at ?? null,
    software: primary.software ?? fallback.software,
    xmp_creator_tool: primary.xmp_creator_tool ?? fallback.xmp_creator_tool ?? null,
    xmp_edited: primary.xmp_edited ?? fallback.xmp_edited ?? null,
    digital_source_type: primary.digital_source_type ?? fallback.digital_source_type ?? null,
    artist: primary.artist ?? fallback.artist ?? null,
    copyright: primary.copyright ?? fallback.copyright ?? null,
    description: primary.description ?? fallback.description ?? null,
    width: primary.width ?? fallback.width,
    height: primary.height ?? fallback.height,
    exif_width: primary.exif_width ?? fallback.exif_width ?? null,
    exif_height: primary.exif_height ?? fallback.exif_height ?? null,
    orientation: primary.orientation ?? fallback.orientation,
    exif_tag_count: mergedTagCount,
  };
};

export type PhotoSliceReader<E = never, R = never> = {
  readonly size: number;
  readonly initialPrefix?: Uint8Array | undefined;
  readonly readRange: (offset: number, length: number) => Effect.Effect<Uint8Array | null, E, R>;
  readonly readSuffix: (length: number) => Effect.Effect<Uint8Array | null, E, R>;
};

export type InspectedPhotoSlices = {
  readonly contentType: DetectedImageType | null;
  readonly headerHash: string | null;
  readonly exif: PhotoExif | null;
};

// Reads bounded header/tail slices (128 KB prefix + optional 256 KB JPEG extension or 64 KB tail)
// so neither the Worker nor the browser ever loads full multi-megabyte photos into memory.
export const inspectPhotoSlices = Effect.fn("photos.inspectSlices")(function* <E, R>(
  reader: PhotoSliceReader<E, R>,
  timeZone: string,
): Effect.fn.Return<InspectedPhotoSlices, E, R> {
  if (reader.size <= 0) {
    return { contentType: null, headerHash: null, exif: null };
  }

  const prefix =
    reader.initialPrefix !== undefined
      ? reader.initialPrefix
      : yield* reader.readRange(0, Math.min(reader.size, PREFIX_BYTES));

  if (prefix === null || prefix.byteLength === 0) {
    return { contentType: null, headerHash: null, exif: null };
  }

  const contentType = detectImageType(prefix);
  const headerHash = yield* computeHeaderFingerprint(prefix);
  let exif = extractExif(prefix, timeZone);

  if (!hasCameraExif(exif) && reader.size > PREFIX_BYTES) {
    const fallbackSlice =
      contentType === "image/jpeg"
        ? yield* reader.readRange(PREFIX_BYTES, Math.min(reader.size - PREFIX_BYTES, JPEG_EXTENDED_PREFIX_BYTES))
        : yield* reader.readSuffix(Math.min(reader.size, SUFFIX_BYTES));

    const tiff = fallbackSlice !== null ? extractEmbeddedTiff(fallbackSlice) : null;

    if (tiff !== null) {
      exif = mergeExif(exif, extractExif(tiff, timeZone));
    }
  }

  return { contentType, headerHash, exif };
});
