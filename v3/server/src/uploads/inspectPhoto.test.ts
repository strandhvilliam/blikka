import { expect, test } from "bun:test";
import { detectImageType, extractEmbeddedTiff, extractExif, parseExifTimestamp } from "./inspectPhoto.ts";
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
