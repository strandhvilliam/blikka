import { expect, test } from "bun:test";
import * as Schema from "effect/Schema";
import { checkSchema } from "../kit/property.ts";
import {
  detectImageType,
  extractEmbeddedTiff,
  extractExif,
  hasCameraExif,
  mergeExif,
  parseExifTimestamp,
} from "./inspectPhoto.ts";
import { PhotoExif } from "./schemas.ts";
import { buildTestJpegWithExif } from "./testJpeg.ts";

// Extracts the raw TIFF payload (skipping SOI + APP1 header + "Exif\0\0" and trailing EOI) from the test JPEG.
const testTiffBytes = () => {
  const jpeg = buildTestJpegWithExif();

  return jpeg.subarray(12, jpeg.byteLength - 2);
};

test("detectImageType identifies JPEG, PNG, WebP, and HEIC magic bytes", () => {
  expect(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
  expect(detectImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");

  const webp = new TextEncoder().encode("RIFF\x00\x00\x00\x00WEBP");

  expect(detectImageType(webp)).toBe("image/webp");

  const heic = new Uint8Array(24);
  new DataView(heic.buffer).setUint32(0, 24, false);
  heic.set(new TextEncoder().encode("ftypmif1\x00\x00\x00\x00heic"), 4);

  expect(detectImageType(heic)).toBe("image/heic");
  expect(detectImageType(new TextEncoder().encode("%PDF-1.7"))).toBeNull();
  expect(detectImageType(new Uint8Array(0))).toBeNull();
});

test("parseExifTimestamp handles offsets, competition time zones, ISO formats, sub-seconds, and unset clocks", () => {
  expect(parseExifTimestamp("2026:07:12 14:30:00", "+02:00", "UTC")).toBe("2026-07-12T12:30:00.000Z");
  expect(parseExifTimestamp("2026:07:12 14:30:00", null, "Europe/Stockholm")).toBe("2026-07-12T12:30:00.000Z");
  expect(parseExifTimestamp("2026:01:12 14:30:00", null, "Europe/Stockholm")).toBe("2026-01-12T13:30:00.000Z");
  expect(parseExifTimestamp("2026:07:12 14:30:00", "+02:00", "UTC", "45")).toBe("2026-07-12T12:30:00.450Z");
  expect(parseExifTimestamp("2026-07-12T14:30:00.123Z", null, "Europe/Stockholm")).toBe("2026-07-12T14:30:00.123Z");
  expect(parseExifTimestamp("2026-07-12T14:30:00+02:00", null, "UTC")).toBe("2026-07-12T12:30:00.000Z");
  expect(parseExifTimestamp("0000:00:00 00:00:00", null, "Europe/Stockholm")).toBeNull();
  expect(parseExifTimestamp("not a date", null, "Europe/Stockholm")).toBeNull();
});

test("extractExif reads camera metadata including separate make and model from a JPEG APP1 header", () => {
  const jpeg = buildTestJpegWithExif();
  const exif = extractExif(jpeg, "Europe/Stockholm");

  expect(exif).not.toBeNull();
  expect(exif?.camera).toBe("Fujifilm X-T5");
  expect(exif?.make).toBe("Fujifilm");
  expect(exif?.model).toBe("X-T5");
  expect(exif?.iso).toBe(400);
  expect(exif?.orientation).toBe(6);
  expect(exif?.raw_taken_at).toBe("2026:07:12 14:30:00");
  expect(exif?.taken_at).toBe("2026-07-12T12:30:00.000Z");
});

test("extractEmbeddedTiff locates PNG eXIf chunks in a tail slice", () => {
  const tiff = testTiffBytes();
  const pngTail = new Uint8Array(64 + 8 + tiff.byteLength);
  new DataView(pngTail.buffer).setUint32(64, tiff.byteLength, false);
  pngTail.set(new TextEncoder().encode("eXIf"), 68);
  pngTail.set(tiff, 72);

  const extracted = extractEmbeddedTiff(pngTail);

  expect(extracted).not.toBeNull();
  expect(extracted?.byteLength).toBe(tiff.byteLength);
});

const Byte = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(255));

const ByteArray = Schema.Array(Byte).check(Schema.isMaxLength(64));

const pad2 = (value: number) => String(value).padStart(2, "0");

const FinitePhotoExif = Schema.Struct({
  ...PhotoExif.fields,
  focal_length: Schema.NullOr(Schema.Finite),
  aperture: Schema.NullOr(Schema.Finite),
  exposure_bias: Schema.NullOr(Schema.Finite),
});

const NullablePhotoExif = Schema.NullOr(FinitePhotoExif);

const exifEquals = (a: PhotoExif | null, b: PhotoExif | null): boolean => {
  if (a === null || b === null) {
    return a === b;
  }

  return (
    a.camera === b.camera &&
    a.make === b.make &&
    a.model === b.model &&
    a.lens === b.lens &&
    a.focal_length === b.focal_length &&
    a.focal_length_35mm === b.focal_length_35mm &&
    a.aperture === b.aperture &&
    a.shutter_speed === b.shutter_speed &&
    a.iso === b.iso &&
    a.exposure_bias === b.exposure_bias &&
    a.flash === b.flash &&
    a.white_balance === b.white_balance &&
    a.taken_at === b.taken_at &&
    a.raw_taken_at === b.raw_taken_at &&
    a.software === b.software &&
    a.width === b.width &&
    a.height === b.height &&
    a.orientation === b.orientation
  );
};

test("detectImageType is total on arbitrary byte buffers and always recognizes valid headers with any suffix", () =>
  checkSchema(ByteArray, (tail) => {
    const raw = new Uint8Array(tail);
    const detected = detectImageType(raw);

    if (
      detected !== null &&
      detected !== "image/jpeg" &&
      detected !== "image/png" &&
      detected !== "image/webp" &&
      detected !== "image/heic"
    ) {
      return false;
    }

    const jpeg = new Uint8Array(3 + tail.length);
    jpeg.set([0xff, 0xd8, 0xff], 0);
    jpeg.set(tail, 3);

    const png = new Uint8Array(8 + tail.length);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    png.set(tail, 8);

    const webp = new Uint8Array(12 + tail.length);
    webp.set(new TextEncoder().encode("RIFF\x00\x00\x00\x00WEBP"), 0);
    webp.set(tail, 12);

    return (
      detectImageType(jpeg) === "image/jpeg" &&
      detectImageType(png) === "image/png" &&
      detectImageType(webp) === "image/webp"
    );
  }));

test("parseExifTimestamp never throws on arbitrary input and preserves exact offset arithmetic", () =>
  checkSchema(
    Schema.Struct({
      year: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1970), Schema.isLessThanOrEqualTo(2099)),
      month: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(12)),
      day: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(28)),
      hour: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(23)),
      minute: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(59)),
      second: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(59)),
      sign: Schema.Literals(["+", "-"]),
      offsetHours: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(12)),
      offsetMinutes: Schema.Literals([0, 30, 45]),
      garbage: Schema.String,
    }),
    ({ year, month, day, hour, minute, second, sign, offsetHours, offsetMinutes, garbage }) => {
      // Total on arbitrary untrusted strings.
      const arbitraryResult = parseExifTimestamp(garbage, null, "UTC");

      if (arbitraryResult !== null && Number.isNaN(Date.parse(arbitraryResult))) {
        return false;
      }

      const exifRaw = `${year}:${pad2(month)}:${pad2(day)} ${pad2(hour)}:${pad2(minute)}:${pad2(second)}`;
      const isoRaw = `${year}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(minute)}:${pad2(second)}`;
      const colonOffset = `${sign}${pad2(offsetHours)}:${pad2(offsetMinutes)}`;
      const compactOffset = `${sign}${pad2(offsetHours)}${pad2(offsetMinutes)}`;

      const expectedMinutes = (sign === "-" ? -1 : 1) * (offsetHours * 60 + offsetMinutes);

      const expected = new Date(
        Date.UTC(year, month - 1, day, hour, minute, second) - expectedMinutes * 60_000,
      ).toISOString();

      return (
        parseExifTimestamp(exifRaw, colonOffset, "UTC") === expected &&
        parseExifTimestamp(isoRaw, compactOffset, "UTC") === expected
      );
    },
  ));

test("mergeExif forms an associative, idempotent monoid with null identity and monotonic hasCameraExif", () =>
  checkSchema(
    Schema.Struct({
      a: NullablePhotoExif,
      b: NullablePhotoExif,
      c: NullablePhotoExif,
    }),
    ({ a, b, c }) => {
      if (!exifEquals(mergeExif(a, null), a) || !exifEquals(mergeExif(null, a), a)) {
        return false;
      }

      if (!exifEquals(mergeExif(a, a), a)) {
        return false;
      }

      if (!exifEquals(mergeExif(mergeExif(a, b), c), mergeExif(a, mergeExif(b, c)))) {
        return false;
      }

      const merged = mergeExif(a, b);

      if ((hasCameraExif(a) || hasCameraExif(b)) && !hasCameraExif(merged)) {
        return false;
      }

      if (a !== null && merged !== null && a.camera !== null && merged.camera !== a.camera) {
        return false;
      }

      return true;
    },
  ));
