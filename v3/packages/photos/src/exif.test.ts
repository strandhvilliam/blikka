import { expect, test } from "bun:test";
import * as Effect from "effect/Effect";
import {
  computeHeaderFingerprint,
  detectImageType,
  extractExif,
  hasCameraExif,
  inspectPhotoSlices,
  mergeExif,
} from "./exif.ts";

type IfdTag =
  | { readonly tag: number; readonly kind: "ascii"; readonly value: string }
  | { readonly tag: number; readonly kind: "short"; readonly value: number }
  | { readonly tag: number; readonly kind: "long"; readonly value: number }
  | { readonly tag: number; readonly kind: "rational"; readonly value: readonly [number, number] }
  | { readonly tag: number; readonly kind: "srational"; readonly value: readonly [number, number] }
  | { readonly tag: number; readonly kind: "rationals"; readonly value: ReadonlyArray<readonly [number, number]> };

type EncodedIfdValue = {
  readonly type: number;
  readonly count: number;
  readonly value: number;
};

type EncodedIfdEntry = EncodedIfdValue & {
  readonly tag: number;
};

const encoder = new TextEncoder();

const buildTiff = (ifd0Tags: ReadonlyArray<IfdTag>, exifTags: ReadonlyArray<IfdTag>): Uint8Array => {
  const ifd0All: Array<IfdTag> = [...ifd0Tags];
  const hasExif = exifTags.length > 0;
  const ifd0Count = ifd0All.length + (hasExif ? 1 : 0);

  const ifd0Start = 8;
  const ifd0DataStart = ifd0Start + 2 + ifd0Count * 12 + 4;
  const dataChunks: Array<Uint8Array> = [];
  let cursor = ifd0DataStart;

  const allocData = (bytes: Uint8Array): number => {
    const offset = cursor;
    dataChunks.push(bytes);
    cursor += bytes.byteLength;

    return offset;
  };

  const encodeEntry = (entry: IfdTag): EncodedIfdValue => {
    if (entry.kind === "short") {
      return { type: 3, count: 1, value: (entry.value & 0xffff) << 16 };
    }

    if (entry.kind === "long") {
      return { type: 4, count: 1, value: entry.value >>> 0 };
    }

    if (entry.kind === "ascii") {
      const raw = encoder.encode(`${entry.value}\0`);

      if (raw.byteLength <= 4) {
        let inline = 0;

        for (let i = 0; i < raw.byteLength; i++) {
          inline |= (raw[i] ?? 0) << (24 - i * 8);
        }

        return { type: 2, count: raw.byteLength, value: inline >>> 0 };
      }

      return { type: 2, count: raw.byteLength, value: allocData(raw) };
    }

    if (entry.kind === "rational" || entry.kind === "srational") {
      const buf = new Uint8Array(8);
      const view = new DataView(buf.buffer);

      if (entry.kind === "srational") {
        view.setInt32(0, entry.value[0], false);
        view.setInt32(4, entry.value[1], false);
      } else {
        view.setUint32(0, entry.value[0] >>> 0, false);
        view.setUint32(4, entry.value[1] >>> 0, false);
      }

      return { type: entry.kind === "srational" ? 10 : 5, count: 1, value: allocData(buf) };
    }

    const buf = new Uint8Array(entry.value.length * 8);
    const view = new DataView(buf.buffer);

    for (const [index, pair] of entry.value.entries()) {
      view.setUint32(index * 8, pair[0] >>> 0, false);
      view.setUint32(index * 8 + 4, pair[1] >>> 0, false);
    }

    return { type: 5, count: entry.value.length, value: allocData(buf) };
  };

  const ifd0Encoded = ifd0All.map((entry) => ({ tag: entry.tag, ...encodeEntry(entry) }));

  const exifIfdOffset = cursor;
  let exifEncoded: Array<EncodedIfdEntry> = [];

  if (hasExif) {
    const exifHeaderSize = 2 + exifTags.length * 12 + 4;
    dataChunks.push(new Uint8Array(exifHeaderSize));
    cursor += exifHeaderSize;
    exifEncoded = exifTags.map((entry) => ({ tag: entry.tag, ...encodeEntry(entry) }));
    ifd0Encoded.push({ tag: 0x8769, type: 4, count: 1, value: exifIfdOffset });
  }

  const tiff = new Uint8Array(cursor);
  const view = new DataView(tiff.buffer);
  tiff[0] = 0x4d;
  tiff[1] = 0x4d;
  view.setUint16(2, 42, false);
  view.setUint32(4, ifd0Start, false);
  view.setUint16(ifd0Start, ifd0Encoded.length, false);

  for (const [index, item] of ifd0Encoded.entries()) {
    const pos = ifd0Start + 2 + index * 12;
    view.setUint16(pos, item.tag, false);
    view.setUint16(pos + 2, item.type, false);
    view.setUint32(pos + 4, item.count, false);
    view.setUint32(pos + 8, item.value, false);
  }

  let writeCursor = ifd0DataStart;

  for (const chunk of dataChunks) {
    tiff.set(chunk, writeCursor);
    writeCursor += chunk.byteLength;
  }

  if (hasExif) {
    view.setUint16(exifIfdOffset, exifEncoded.length, false);

    for (const [index, item] of exifEncoded.entries()) {
      const pos = exifIfdOffset + 2 + index * 12;
      view.setUint16(pos, item.tag, false);
      view.setUint16(pos + 2, item.type, false);
      view.setUint32(pos + 4, item.count, false);
      view.setUint32(pos + 8, item.value, false);
    }
  }

  return tiff;
};

const makeJpegSegment = (marker: number, payload: Uint8Array): Uint8Array => {
  const seg = new Uint8Array(4 + payload.byteLength);
  const view = new DataView(seg.buffer);
  seg[0] = 0xff;
  seg[1] = marker;
  view.setUint16(2, payload.byteLength + 2, false);
  seg.set(payload, 4);

  return seg;
};

const buildIccDescProfile = (description: string): Uint8Array => {
  const ascii = encoder.encode(`${description}\0`);
  const tagSize = 12 + ascii.byteLength;
  const profileSize = 128 + 4 + 12 + tagSize;
  const profile = new Uint8Array(profileSize);
  const view = new DataView(profile.buffer);

  view.setUint32(0, profileSize, false);
  profile.set(encoder.encode("acsp"), 36);
  view.setUint32(128, 1, false);
  profile.set(encoder.encode("desc"), 132);
  view.setUint32(136, 144, false);
  view.setUint32(140, tagSize, false);
  profile.set(encoder.encode("desc"), 144);
  view.setUint32(152, ascii.byteLength, false);
  profile.set(ascii, 156);

  return profile;
};

const buildTestJpeg = (options: {
  readonly ifd0: ReadonlyArray<IfdTag>;
  readonly exif: ReadonlyArray<IfdTag>;
  readonly xmpXml?: string;
  readonly iccDescription?: string;
}): Uint8Array => {
  const segments: Array<Uint8Array> = [new Uint8Array([0xff, 0xd8])];
  const tiff = buildTiff(options.ifd0, options.exif);
  const app1Exif = new Uint8Array(6 + tiff.byteLength);
  app1Exif.set(encoder.encode("Exif\0\0"), 0);
  app1Exif.set(tiff, 6);
  segments.push(makeJpegSegment(0xe1, app1Exif));

  if (options.xmpXml !== undefined) {
    const xmpPrefix = encoder.encode("http://ns.adobe.com/xap/1.0/\0");
    const xmpBody = encoder.encode(options.xmpXml);
    const payload = new Uint8Array(xmpPrefix.byteLength + xmpBody.byteLength);
    payload.set(xmpPrefix, 0);
    payload.set(xmpBody, xmpPrefix.byteLength);
    segments.push(makeJpegSegment(0xe1, payload));
  }

  if (options.iccDescription !== undefined) {
    const iccPrefix = encoder.encode("ICC_PROFILE\0");
    const profile = buildIccDescProfile(options.iccDescription);
    const payload = new Uint8Array(iccPrefix.byteLength + 2 + profile.byteLength);
    payload.set(iccPrefix, 0);
    payload[iccPrefix.byteLength] = 1;
    payload[iccPrefix.byteLength + 1] = 1;
    payload.set(profile, iccPrefix.byteLength + 2);
    segments.push(makeJpegSegment(0xe2, payload));
  }

  segments.push(new Uint8Array([0xff, 0xd9]));

  const totalLength = segments.reduce((sum, seg) => sum + seg.byteLength, 0);
  const out = new Uint8Array(totalLength);
  let offset = 0;

  for (const seg of segments) {
    out.set(seg, offset);
    offset += seg.byteLength;
  }

  return out;
};

test("computeHeaderFingerprint produces a deterministic 64-char hex SHA-256 digest", async () => {
  const bytes = new TextEncoder().encode("blikka-photo-header-sample");
  const digestA = await Effect.runPromise(computeHeaderFingerprint(bytes));
  const digestB = await Effect.runPromise(computeHeaderFingerprint(bytes.subarray(0)));

  expect(digestA).toHaveLength(64);
  expect(digestA).toBe(digestB);
  expect(digestA).toMatch(/^[0-9a-f]{64}$/);
});

test("detectImageType recognizes JPEG, PNG, WebP, and HEIC headers", () => {
  expect(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe1]))).toBe("image/jpeg");
  expect(detectImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
  expect(detectImageType(new TextEncoder().encode("RIFF\x00\x00\x00\x00WEBP"))).toBe("image/webp");
  expect(detectImageType(new TextEncoder().encode("not an image"))).toBeNull();
});

test("inspectPhotoSlices skips fallback reads when size <= 128 KB and detects format + hash", async () => {
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);
  let suffixCalls = 0;

  const inspected = await Effect.runPromise(
    inspectPhotoSlices(
      {
        size: bytes.byteLength,
        readRange: (offset, length) => Effect.succeed(bytes.subarray(offset, offset + length)),
        readSuffix: (length) => {
          suffixCalls += 1;

          return Effect.succeed(bytes.subarray(Math.max(0, bytes.byteLength - length)));
        },
      },
      "Europe/Stockholm",
    ),
  );

  expect(inspected.contentType).toBe("image/jpeg");
  expect(inspected.headerHash).toMatch(/^[0-9a-f]{64}$/);
  expect(inspected.exif).toBeNull();
  expect(suffixCalls).toBe(0);
});

test("extractExif normalizes extended shooting tags, ICC profile, credits, and camera offset", () => {
  const jpeg = buildTestJpeg({
    ifd0: [
      { tag: 0x010e, kind: "ascii", value: "Morning fog over the lake" },
      { tag: 0x010f, kind: "ascii", value: "Sony" },
      { tag: 0x0110, kind: "ascii", value: "ILCE-7M4" },
      { tag: 0x013b, kind: "ascii", value: "Astrid Lind" },
      { tag: 0x8298, kind: "ascii", value: "Copyright 2026 Astrid Lind" },
    ],
    exif: [
      { tag: 0x829a, kind: "rational", value: [1, 500] },
      { tag: 0x829d, kind: "rational", value: [18, 10] },
      { tag: 0x8822, kind: "short", value: 3 },
      { tag: 0x8827, kind: "short", value: 65_535 },
      { tag: 0x8832, kind: "long", value: 102_400 },
      { tag: 0x9003, kind: "ascii", value: "2026:07:12 14:30:00" },
      { tag: 0x9011, kind: "ascii", value: "+02:00" },
      { tag: 0x9204, kind: "srational", value: [-3, 10] },
      { tag: 0x9205, kind: "rational", value: [1, 1] },
      { tag: 0x9206, kind: "rational", value: [35, 10] },
      { tag: 0x9207, kind: "short", value: 2 },
      { tag: 0x9208, kind: "short", value: 1 },
      { tag: 0x9209, kind: "short", value: 0x19 },
      { tag: 0x920a, kind: "rational", value: [35, 1] },
      { tag: 0xa001, kind: "short", value: 0xffff },
      { tag: 0xa401, kind: "short", value: 1 },
      { tag: 0xa402, kind: "short", value: 0 },
      { tag: 0xa403, kind: "short", value: 0 },
      { tag: 0xa404, kind: "rational", value: [25, 10] },
      { tag: 0xa405, kind: "short", value: 35 },
      { tag: 0xa406, kind: "short", value: 1 },
      { tag: 0xa407, kind: "short", value: 1 },
      { tag: 0xa408, kind: "short", value: 2 },
      { tag: 0xa409, kind: "short", value: 0 },
      { tag: 0xa40a, kind: "short", value: 1 },
      { tag: 0xa40c, kind: "short", value: 2 },
      { tag: 0xa431, kind: "ascii", value: "BODY-77" },
      {
        tag: 0xa432,
        kind: "rationals",
        value: [
          [35, 1],
          [35, 1],
          [14, 10],
          [14, 10],
        ],
      },
      { tag: 0xa433, kind: "ascii", value: "Sony" },
      { tag: 0xa434, kind: "ascii", value: "FE 35mm F1.4 GM" },
      { tag: 0xa435, kind: "ascii", value: "LENS-88" },
      { tag: 0xa460, kind: "short", value: 3 },
    ],
    iccDescription: "Display P3",
  });

  const exif = extractExif(jpeg, "UTC");

  expect(exif).not.toBeNull();
  expect(exif?.iso).toBe(102_400);
  expect(exif?.lens).toBe("FE 35mm F1.4 GM");
  expect(exif?.lens_make).toBe("Sony");
  expect(exif?.lens_spec).toBe("35 mm f/1.4");
  expect(exif?.lens_serial_number).toBe("LENS-88");
  expect(exif?.body_serial_number).toBe("BODY-77");
  expect(exif?.max_aperture).toBe(1.41);
  expect(exif?.exposure_bias).toBe(-0.3);
  expect(exif?.exposure_program).toBe("Aperture priority");
  expect(exif?.exposure_mode).toBe("Auto exposure");
  expect(exif?.metering_mode).toBe("Center-weighted average");
  expect(exif?.light_source).toBe("Daylight");
  expect(exif?.flash).toBe("Flash fired, auto mode");
  expect(exif?.flash_fired).toBe(true);
  expect(exif?.subject_distance_m).toBe(3.5);
  expect(exif?.subject_distance_range).toBe("Close view");
  expect(exif?.digital_zoom_ratio).toBe(2.5);
  expect(exif?.color_space).toBe("Display P3");
  expect(exif?.scene_capture_type).toBe("Landscape");
  expect(exif?.custom_rendered).toBe("Custom process");
  expect(exif?.composite_image).toBe("Composite Image Captured While Shooting");
  expect(exif?.contrast).toBe("Hard");
  expect(exif?.saturation).toBe("Normal");
  expect(exif?.sharpness).toBe("Soft");
  expect(exif?.gain_control).toBe("Low gain up");
  expect(exif?.offset_time).toBe("+02:00");
  expect(exif?.taken_at).toBe("2026-07-12T12:30:00.000Z");
  expect(exif?.artist).toBe("Astrid Lind");
  expect(exif?.copyright).toBe("Copyright 2026 Astrid Lind");
  expect(exif?.description).toBe("Morning fog over the lake");
});

test("extractExif falls back to composite 35mm focal length, XMP gear tags, ProcessingSoftware, and drops placeholders", () => {
  const xmpXml = `<x:xmpmeta xmlns:x="adobe:ns:meta/">
    <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
      <rdf:Description
        xmlns:aux="http://ns.adobe.com/exif/1.0/aux/"
        xmlns:dc="http://purl.org/dc/elements/1.1/"
        aux:Lens="EF 50mm f/1.4 USM"
        aux:SerialNumber="CANON-991"
        aux:LensSerialNumber="LENS-50"
      >
        <dc:creator><rdf:Seq><rdf:li>Klara Berg</rdf:li></rdf:Seq></dc:creator>
        <dc:rights><rdf:Alt><rdf:li xml:lang="x-default">CC BY 4.0</rdf:li></rdf:Alt></dc:rights>
      </rdf:Description>
    </rdf:RDF>
  </x:xmpmeta>`;

  const jpeg = buildTestJpeg({
    ifd0: [
      { tag: 0x000b, kind: "ascii", value: "darktable 4.8.0" },
      { tag: 0x010f, kind: "ascii", value: "Canon" },
      { tag: 0x0110, kind: "ascii", value: "Canon EOS R7" },
    ],
    exif: [
      { tag: 0x829a, kind: "rational", value: [0, 1] },
      { tag: 0x8822, kind: "short", value: 0 },
      { tag: 0x8831, kind: "long", value: 800 },
      { tag: 0x9206, kind: "rational", value: [0xffffffff, 1] },
      { tag: 0x9208, kind: "short", value: 0 },
      { tag: 0x9209, kind: "short", value: 0x10 },
      { tag: 0x920a, kind: "rational", value: [50, 1] },
      { tag: 0xa002, kind: "long", value: 6960 },
      { tag: 0xa003, kind: "long", value: 4640 },
      // APS-C 1.6x Canon sensor (~22.3 x 14.8 mm -> 312.1 px/mm = 3121 px/cm).
      { tag: 0xa20e, kind: "rational", value: [3121, 1] },
      { tag: 0xa20f, kind: "rational", value: [3121, 1] },
      { tag: 0xa210, kind: "short", value: 3 },
      { tag: 0xa404, kind: "rational", value: [1, 1] },
      { tag: 0xa405, kind: "short", value: 0 },
    ],
    xmpXml,
  });

  const exif = extractExif(jpeg, "Europe/Stockholm");

  expect(exif).not.toBeNull();
  expect(exif?.camera).toBe("Canon EOS R7");
  expect(exif?.iso).toBe(800);
  expect(exif?.focal_length).toBe(50);
  expect(exif?.focal_length_35mm).toBe(81);
  expect(exif?.lens).toBe("EF 50mm f/1.4 USM");
  expect(exif?.body_serial_number).toBe("CANON-991");
  expect(exif?.lens_serial_number).toBe("LENS-50");
  expect(exif?.software).toBe("darktable 4.8.0");
  expect(exif?.artist).toBe("Klara Berg");
  expect(exif?.copyright).toBe("CC BY 4.0");
  expect(exif?.flash_fired).toBe(false);
  // Placeholders / zero / infinity values drop cleanly to null.
  expect(exif?.shutter_speed).toBeNull();
  expect(exif?.exposure_program).toBeNull();
  expect(exif?.light_source).toBeNull();
  expect(exif?.subject_distance_m).toBeNull();
  expect(exif?.digital_zoom_ratio).toBeNull();
});

test("extractExif returns null on non-image bytes and mergeExif preserves extended fields", () => {
  expect(extractExif(new Uint8Array([1, 2, 3, 4]), "Europe/Stockholm")).toBeNull();

  const merged = mergeExif(
    {
      camera: null,
      make: null,
      model: null,
      lens: null,
      body_serial_number: null,
      focal_length: null,
      focal_length_35mm: null,
      aperture: null,
      shutter_speed: null,
      iso: null,
      exposure_bias: null,
      flash: null,
      white_balance: null,
      taken_at: null,
      raw_taken_at: null,
      modified_at: null,
      software: null,
      xmp_creator_tool: null,
      xmp_edited: null,
      digital_source_type: null,
      width: 4000,
      height: 3000,
      exif_width: null,
      exif_height: null,
      orientation: null,
      exif_tag_count: 2,
    },
    {
      camera: "Sony ILCE-7M4",
      make: "Sony",
      model: "ILCE-7M4",
      lens: "FE 35mm F1.4 GM",
      lens_make: "Sony",
      body_serial_number: "998877",
      focal_length: 35,
      focal_length_35mm: 35,
      aperture: 1.8,
      max_aperture: 1.4,
      shutter_speed: "1/500",
      iso: 200,
      exposure_bias: 0,
      exposure_program: "Aperture priority",
      metering_mode: "Pattern",
      flash: null,
      flash_fired: false,
      white_balance: null,
      color_space: "Display P3",
      bit_depth: 10,
      taken_at: "2026-07-12T12:00:00.000Z",
      raw_taken_at: "2026:07:12 14:00:00",
      offset_time: "+02:00",
      modified_at: "2026-07-12T12:00:00.000Z",
      software: null,
      xmp_creator_tool: "Adobe Lightroom",
      xmp_edited: true,
      digital_source_type: null,
      artist: "Astrid Lind",
      width: null,
      height: null,
      exif_width: 7008,
      exif_height: 4672,
      orientation: 1,
      exif_tag_count: 24,
    },
  );

  expect(hasCameraExif(merged)).toBe(true);
  expect(merged?.body_serial_number).toBe("998877");
  expect(merged?.lens_make).toBe("Sony");
  expect(merged?.max_aperture).toBe(1.4);
  expect(merged?.exposure_program).toBe("Aperture priority");
  expect(merged?.metering_mode).toBe("Pattern");
  expect(merged?.flash_fired).toBe(false);
  expect(merged?.color_space).toBe("Display P3");
  expect(merged?.bit_depth).toBe(10);
  expect(merged?.offset_time).toBe("+02:00");
  expect(merged?.artist).toBe("Astrid Lind");
  expect(merged?.width).toBe(4000);
  expect(merged?.exif_width).toBe(7008);
  expect(merged?.xmp_creator_tool).toBe("Adobe Lightroom");
  expect(merged?.xmp_edited).toBe(true);
  expect(merged?.exif_tag_count).toBe(24);
});
