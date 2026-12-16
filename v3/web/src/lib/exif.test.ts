import { expect, test } from "bun:test";
import * as Effect from "effect/Effect";
import { parseClientExifTimestamp, readPhotoExif, resolveContentType } from "./exif.ts";

// Minimal big-endian TIFF block with Make = "Fujifilm", Model = "X-T5", DateTimeOriginal, OffsetTimeOriginal, ISO 400.
const buildMinimalTiff = (): Uint8Array => {
  const encoder = new TextEncoder();

  const values: Array<Uint8Array> = [
    encoder.encode("Fujifilm\0"),
    encoder.encode("X-T5\0"),
    encoder.encode("2026:07:12 14:30:00\0"),
    encoder.encode("+02:00\0"),
  ];

  const ifd0Offset = 8;
  const ifd0Size = 2 + 3 * 12 + 4;
  const exifIfdOffset = ifd0Offset + ifd0Size;
  const exifIfdSize = 2 + 3 * 12 + 4;
  let dataCursor = exifIfdOffset + exifIfdSize;
  const offsets: Array<number> = [];

  for (const val of values) {
    offsets.push(dataCursor);
    dataCursor += val.byteLength;
  }

  const tiff = new Uint8Array(dataCursor);
  const view = new DataView(tiff.buffer);
  tiff.set([0x4d, 0x4d, 0x00, 0x2a], 0);
  view.setUint32(4, ifd0Offset, false);

  const writeEntry = (pos: number, tag: number, type: number, count: number, valOrOffset: number) => {
    view.setUint16(pos, tag, false);
    view.setUint16(pos + 2, type, false);
    view.setUint32(pos + 4, count, false);
    view.setUint32(pos + 8, valOrOffset, false);
  };

  view.setUint16(ifd0Offset, 3, false);
  writeEntry(ifd0Offset + 2, 0x010f, 2, values[0]!.byteLength, offsets[0]!);
  writeEntry(ifd0Offset + 14, 0x0110, 2, values[1]!.byteLength, offsets[1]!);
  writeEntry(ifd0Offset + 26, 0x8769, 4, 1, exifIfdOffset);
  view.setUint32(ifd0Offset + 38, 0, false);

  view.setUint16(exifIfdOffset, 3, false);
  writeEntry(exifIfdOffset + 2, 0x8827, 3, 1, 400 << 16);
  writeEntry(exifIfdOffset + 14, 0x9003, 2, values[2]!.byteLength, offsets[2]!);
  writeEntry(exifIfdOffset + 26, 0x9011, 2, values[3]!.byteLength, offsets[3]!);
  view.setUint32(exifIfdOffset + 38, 0, false);

  for (let i = 0; i < values.length; i++) {
    tiff.set(values[i]!, offsets[i]!);
  }

  return tiff;
};

test("resolveContentType reads standard MIME types and falls back to file extensions for HEIC", () => {
  expect(resolveContentType({ type: "image/jpeg", name: "photo.jpg" })).toBe("image/jpeg");
  expect(resolveContentType({ type: "image/jpg", name: "photo.jpg" })).toBe("image/jpeg");
  expect(resolveContentType({ type: "image/heic", name: "IMG_001.HEIC" })).toBe("image/heic");
  expect(resolveContentType({ type: "", name: "IMG_001.HEIC" })).toBe("image/heic");
  expect(resolveContentType({ type: "", name: "IMG_001.heif" })).toBe("image/heif");
  expect(resolveContentType({ type: "", name: "shot.webp" })).toBe("image/webp");
  expect(resolveContentType({ type: "application/pdf", name: "doc.pdf" })).toBeNull();
  expect(resolveContentType({ type: "", name: "notes.txt" })).toBeNull();
});

test("parseClientExifTimestamp supports EXIF colons, ISO hyphens, sub-seconds, and rejects unset clocks", () => {
  expect(parseClientExifTimestamp("2026:07:12 14:30:00", "+02:00", "45")).toBe(Date.parse("2026-07-12T12:30:00.450Z"));
  expect(parseClientExifTimestamp("2026-07-12T14:30:00.123Z", null)).toBe(Date.parse("2026-07-12T14:30:00.123Z"));
  expect(parseClientExifTimestamp("0000:00:00 00:00:00", null)).toBeNull();
});

test("readPhotoExif extracts EXIF from tail slices past 128 KB without reading the full file", async () => {
  const tiff = buildMinimalTiff();
  const bodySize = 180_000;
  const heicBytes = new Uint8Array(24 + bodySize + 6 + tiff.byteLength);

  new DataView(heicBytes.buffer).setUint32(0, 24, false);
  heicBytes.set(new TextEncoder().encode("ftypmif1\x00\x00\x00\x00heic"), 4);
  heicBytes.set(new TextEncoder().encode("Exif\0\0"), 24 + bodySize);
  heicBytes.set(tiff, 24 + bodySize + 6);

  const file = new File([heicBytes], "IMG_0001.HEIC", { type: "image/heic" });
  const exif = await Effect.runPromise(readPhotoExif(file));

  expect(exif).not.toBeNull();
  expect(exif?.camera).toBe("Fujifilm X-T5");
  expect(exif?.iso).toBe(400);
  expect(exif?.capturedAt).toBe(Date.parse("2026-07-12T12:30:00.000Z"));
});
