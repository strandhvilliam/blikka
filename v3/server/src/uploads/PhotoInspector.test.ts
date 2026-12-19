import { expect, test } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Storage } from "../storage/Storage.ts";
import { PhotoInspector } from "./PhotoInspector.ts";
import { buildTestJpegWithExif } from "./testJpeg.ts";

const testLayer = () => PhotoInspector.layer.pipe(Layer.provideMerge(Storage.memory()));

// Extracts the raw TIFF payload (skipping SOI + APP1 header + "Exif\0\0" and trailing EOI) from the test JPEG.
const testTiffBytes = () => {
  const jpeg = buildTestJpegWithExif();

  return jpeg.subarray(12, jpeg.byteLength - 2);
};

test("PhotoInspector validates existence, magic bytes, and EXIF in storage", async () => {
  const jpeg = buildTestJpegWithExif();

  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const storage = yield* Storage;
      const inspector = yield* PhotoInspector;

      yield* storage.put("photos/valid.jpg", jpeg, { contentType: "image/jpeg" });
      yield* storage.put("photos/fake.jpg", new TextEncoder().encode("not an image"), { contentType: "image/jpeg" });
      yield* storage.put("photos/empty.jpg", new Uint8Array(0), { contentType: "image/jpeg" });

      const missing = yield* inspector.inspect("photos/missing.jpg", "Europe/Stockholm");
      const fake = yield* inspector.inspect("photos/fake.jpg", "Europe/Stockholm");
      const empty = yield* inspector.inspect("photos/empty.jpg", "Europe/Stockholm");
      const valid = yield* inspector.inspect("photos/valid.jpg", "Europe/Stockholm");

      return { missing, fake, empty, valid };
    }).pipe(Effect.provide(testLayer())),
  );

  expect(result.missing).toEqual({ ok: false, reason: "missing_file" });
  expect(result.fake).toEqual({ ok: false, reason: "unsupported_format" });
  expect(result.empty).toEqual({ ok: false, reason: "unsupported_format" });

  if (!result.valid.ok) {
    throw new Error(`expected valid photo, got ${result.valid.reason}`);
  }

  expect(result.valid.photo.contentType).toBe("image/jpeg");
  expect(result.valid.photo.byteSize).toBe(jpeg.byteLength);
  expect(result.valid.photo.exif?.camera).toBe("Fujifilm X-T5");
  expect(result.valid.photo.exif?.iso).toBe(400);
});

test("PhotoInspector extracts trailing EXIF from PNG, WebP, and HEIC tail slices past 128 KB", async () => {
  const tiff = testTiffBytes();
  const bodySize = 180_000;

  // PNG with eXIf chunk at the tail
  const png = new Uint8Array(8 + bodySize + 4 + 4 + tiff.byteLength);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const pngChunkStart = 8 + bodySize;
  new DataView(png.buffer).setUint32(pngChunkStart, tiff.byteLength, false);
  png.set(new TextEncoder().encode("eXIf"), pngChunkStart + 4);
  png.set(tiff, pngChunkStart + 8);

  // WebP with EXIF chunk at the tail
  const webp = new Uint8Array(12 + bodySize + 8 + tiff.byteLength);
  webp.set(new TextEncoder().encode("RIFF\x00\x00\x00\x00WEBP"), 0);
  const webpChunkStart = 12 + bodySize;
  webp.set(new TextEncoder().encode("EXIF"), webpChunkStart);
  new DataView(webp.buffer).setUint32(webpChunkStart + 4, tiff.byteLength, true);
  webp.set(tiff, webpChunkStart + 8);

  // HEIC with trailing Exif\0\0 payload after 180 KB mdat
  const heic = new Uint8Array(24 + bodySize + 6 + tiff.byteLength);
  new DataView(heic.buffer).setUint32(0, 24, false);
  heic.set(new TextEncoder().encode("ftypmif1\x00\x00\x00\x00heic"), 4);
  const heicExifStart = 24 + bodySize;
  heic.set(new TextEncoder().encode("Exif\0\0"), heicExifStart);
  heic.set(tiff, heicExifStart + 6);

  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const storage = yield* Storage;
      const inspector = yield* PhotoInspector;

      yield* storage.put("photos/tail.png", png);
      yield* storage.put("photos/tail.webp", webp);
      yield* storage.put("photos/tail.heic", heic);

      const pngResult = yield* inspector.inspect("photos/tail.png", "Europe/Stockholm");
      const webpResult = yield* inspector.inspect("photos/tail.webp", "Europe/Stockholm");
      const heicResult = yield* inspector.inspect("photos/tail.heic", "Europe/Stockholm");

      return { pngResult, webpResult, heicResult };
    }).pipe(Effect.provide(testLayer())),
  );

  for (const item of [result.pngResult, result.webpResult, result.heicResult]) {
    if (!item.ok) {
      throw new Error(`expected tail EXIF inspection to succeed, got ${item.reason}`);
    }

    expect(item.photo.exif?.camera).toBe("Fujifilm X-T5");
    expect(item.photo.exif?.iso).toBe(400);
  }
});

test("PhotoInspector extracts JPEG EXIF pushed past 128 KB by a large header segment", async () => {
  const tiff = testTiffBytes();
  const paddingBytes = 150_000;
  const jpeg = new Uint8Array(2 + paddingBytes + 6 + tiff.byteLength + 2);

  jpeg[0] = 0xff;
  jpeg[1] = 0xd8;
  jpeg[2] = 0xff;
  jpeg[3] = 0xe2;
  const exifStart = 2 + paddingBytes;
  jpeg.set(new TextEncoder().encode("Exif\0\0"), exifStart);
  jpeg.set(tiff, exifStart + 6);
  jpeg[jpeg.byteLength - 2] = 0xff;
  jpeg[jpeg.byteLength - 1] = 0xd9;

  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const storage = yield* Storage;
      const inspector = yield* PhotoInspector;

      yield* storage.put("photos/big-header.jpg", jpeg);

      return yield* inspector.inspect("photos/big-header.jpg", "Europe/Stockholm");
    }).pipe(Effect.provide(testLayer())),
  );

  if (!result.ok) {
    throw new Error(`expected big-header inspection to succeed, got ${result.reason}`);
  }

  expect(result.photo.contentType).toBe("image/jpeg");
  expect(result.photo.exif?.camera).toBe("Fujifilm X-T5");
  expect(result.photo.exif?.iso).toBe(400);
});
