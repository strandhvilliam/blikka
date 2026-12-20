import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export type CameraProfile = {
  readonly make: string;
  readonly model: string;
  readonly lens: string;
  readonly focalLengthMm: number;
  readonly aperture: number;
  readonly shutterDenom: number;
  readonly iso: number;
  readonly software?: string | undefined;
};

export type SeedPhotoExif = {
  readonly camera: CameraProfile;
  readonly takenAt: Date;
  readonly offset?: string | undefined;
  readonly softwareOverride?: string | undefined;
};

export const CAMERA_PROFILES: ReadonlyArray<CameraProfile> = [
  {
    make: "FUJIFILM",
    model: "X100VI",
    lens: "FUJINON 23mm f/2",
    focalLengthMm: 23,
    aperture: 2.0,
    shutterDenom: 500,
    iso: 400,
  },
  {
    make: "LEICA CAMERA AG",
    model: "LEICA Q3",
    lens: "SUMMILUX 1:1.7/28 ASPH.",
    focalLengthMm: 28,
    aperture: 2.8,
    shutterDenom: 1000,
    iso: 200,
  },
  {
    make: "SONY",
    model: "ILCE-7CM2",
    lens: "FE 40mm F2.5 G",
    focalLengthMm: 40,
    aperture: 2.5,
    shutterDenom: 640,
    iso: 320,
  },
  {
    make: "RICOH IMAGING COMPANY, LTD.",
    model: "RICOH GR IIIx",
    lens: "GR LENS 26.1mm F2.8",
    focalLengthMm: 26,
    aperture: 4.0,
    shutterDenom: 320,
    iso: 800,
  },
  {
    make: "NIKON CORPORATION",
    model: "NIKON Z f",
    lens: "NIKKOR Z 40mm f/2",
    focalLengthMm: 40,
    aperture: 2.0,
    shutterDenom: 800,
    iso: 250,
  },
  {
    make: "Canon",
    model: "Canon EOS R6m2",
    lens: "RF35mm F1.8 MACRO IS STM",
    focalLengthMm: 35,
    aperture: 2.2,
    shutterDenom: 400,
    iso: 500,
  },
  {
    make: "FUJIFILM",
    model: "X-T5",
    lens: "XF35mmF1.4 R",
    focalLengthMm: 35,
    aperture: 2.8,
    shutterDenom: 1250,
    iso: 160,
  },
];

export const PHONE_PROFILES: ReadonlyArray<CameraProfile> = [
  {
    make: "Apple",
    model: "iPhone 16 Pro",
    lens: "iPhone 16 Pro back triple camera 6.765mm f/1.78",
    focalLengthMm: 24,
    aperture: 1.8,
    shutterDenom: 1200,
    iso: 100,
  },
  {
    make: "Google",
    model: "Pixel 9 Pro",
    lens: "Pixel 9 Pro back camera 6.9mm f/1.68",
    focalLengthMm: 24,
    aperture: 1.7,
    shutterDenom: 800,
    iso: 125,
  },
  {
    make: "Apple",
    model: "iPhone 15 Pro",
    lens: "iPhone 15 Pro back triple camera 6.765mm f/1.78",
    focalLengthMm: 24,
    aperture: 1.8,
    shutterDenom: 640,
    iso: 200,
  },
];

export type SamplePhotoAsset = {
  readonly name: string;
  readonly bytes: Uint8Array;
};

const ASSETS_ROOT = resolve(import.meta.dir, "../../web/src/assets");

export const loadSamplePhotoAssets = (): ReadonlyArray<SamplePhotoAsset> => {
  const contactDir = resolve(ASSETS_ROOT, "contact-sheet");
  const landingDir = resolve(ASSETS_ROOT, "landing");

  const contactFiles = existsSync(contactDir)
    ? readdirSync(contactDir)
        .filter((file) => file.endsWith(".jpg"))
        .sort()
        .map((file) => ({ name: file, bytes: new Uint8Array(readFileSync(resolve(contactDir, file))) }))
    : [];

  const landingFiles = readdirSync(landingDir)
    .filter((file) => file.endsWith(".jpg"))
    .sort()
    .map((file) => ({ name: file, bytes: new Uint8Array(readFileSync(resolve(landingDir, file))) }));

  const all = [...contactFiles, ...landingFiles];

  if (all.length === 0) {
    throw new Error(`No sample JPEG assets found under ${ASSETS_ROOT}`);
  }

  return all;
};

const pad2 = (value: number) => String(value).padStart(2, "0");

const formatExifTimestamp = (date: Date, timeZone = "Europe/Stockholm") => {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZoneName: "longOffset",
  }).formatToParts(date);

  const byType = new Map(parts.map((part) => [part.type, part.value]));
  const year = byType.get("year") ?? String(date.getUTCFullYear());
  const month = byType.get("month") ?? pad2(date.getUTCMonth() + 1);
  const day = byType.get("day") ?? pad2(date.getUTCDate());
  const hour = byType.get("hour") ?? pad2(date.getUTCHours());
  const minute = byType.get("minute") ?? pad2(date.getUTCMinutes());
  const second = byType.get("second") ?? pad2(date.getUTCSeconds());
  const tzName = byType.get("timeZoneName") ?? "GMT+01:00";
  const offsetMatch = tzName.match(/GMT([+-]\d{2}:\d{2})/);

  return {
    raw: `${year}:${month}:${day} ${hour}:${minute}:${second}`,
    offset: offsetMatch?.[1] ?? "+01:00",
  };
};

type TiffEntry =
  | { readonly tag: number; readonly kind: "ascii"; readonly value: string }
  | { readonly tag: number; readonly kind: "short"; readonly value: number }
  | { readonly tag: number; readonly kind: "long"; readonly value: number }
  | { readonly tag: number; readonly kind: "rational"; readonly num: number; readonly den: number };

const encodeAscii = (value: string): Uint8Array => {
  const withNull = `${value}\0`;
  const out = new Uint8Array(withNull.length);

  for (let i = 0; i < withNull.length; i++) {
    out[i] = withNull.charCodeAt(i) & 0x7f;
  }

  return out;
};

const buildExifApp1Segment = (meta: SeedPhotoExif): Uint8Array => {
  const { raw, offset } = formatExifTimestamp(meta.takenAt);
  const software = meta.softwareOverride ?? meta.camera.software;

  const exifEntries: Array<TiffEntry> = [
    { tag: 0x829a, kind: "rational", num: 1, den: Math.max(1, Math.round(meta.camera.shutterDenom)) },
    { tag: 0x829d, kind: "rational", num: Math.round(meta.camera.aperture * 10), den: 10 },
    { tag: 0x8827, kind: "short", value: Math.min(65535, Math.max(50, Math.round(meta.camera.iso))) },
    { tag: 0x9003, kind: "ascii", value: raw },
    { tag: 0x9011, kind: "ascii", value: meta.offset ?? offset },
    { tag: 0x920a, kind: "rational", num: Math.round(meta.camera.focalLengthMm * 10), den: 10 },
    { tag: 0xa434, kind: "ascii", value: meta.camera.lens },
  ];

  // Placeholder value for ExifIFDPointer (0x8769) gets filled once IFD0 layout is known.
  const ifd0Entries: Array<TiffEntry> = [
    { tag: 0x010f, kind: "ascii", value: meta.camera.make },
    { tag: 0x0110, kind: "ascii", value: meta.camera.model },
    { tag: 0x0112, kind: "short", value: 1 },
    ...(software ? [{ tag: 0x0131, kind: "ascii" as const, value: software }] : []),
    { tag: 0x8769, kind: "long", value: 0 },
  ];

  const ifdSize = (count: number) => 2 + count * 12 + 4;

  const extraSize = (entries: ReadonlyArray<TiffEntry>) =>
    entries.reduce((sum, entry) => {
      if (entry.kind === "rational") {
        return sum + 8;
      }

      if (entry.kind === "ascii") {
        const len = entry.value.length + 1;

        return sum + (len > 4 ? len + (len % 2) : 0);
      }

      return sum;
    }, 0);

  const ifd0Offset = 8;
  const ifd0DataOffset = ifd0Offset + ifdSize(ifd0Entries.length);
  const exifIfdOffset = ifd0DataOffset + extraSize(ifd0Entries);
  const exifDataOffset = exifIfdOffset + ifdSize(exifEntries.length);
  const totalTiffLength = exifDataOffset + extraSize(exifEntries);

  const tiff = new Uint8Array(totalTiffLength);
  const view = new DataView(tiff.buffer);

  // Big-endian TIFF header ("MM", 42, IFD0 at offset 8).
  tiff[0] = 0x4d;
  tiff[1] = 0x4d;
  view.setUint16(2, 42, false);
  view.setUint32(4, ifd0Offset, false);

  const writeIfd = (startOffset: number, dataStart: number, entries: ReadonlyArray<TiffEntry>) => {
    view.setUint16(startOffset, entries.length, false);
    let cursor = startOffset + 2;
    let dataCursor = dataStart;

    for (const entry of entries) {
      view.setUint16(cursor, entry.tag, false);

      if (entry.kind === "short") {
        view.setUint16(cursor + 2, 3, false);
        view.setUint32(cursor + 4, 1, false);
        view.setUint16(cursor + 8, entry.value, false);
        view.setUint16(cursor + 10, 0, false);
      } else if (entry.kind === "long") {
        view.setUint16(cursor + 2, 4, false);
        view.setUint32(cursor + 4, 1, false);
        view.setUint32(cursor + 8, entry.tag === 0x8769 ? exifIfdOffset : entry.value, false);
      } else if (entry.kind === "rational") {
        view.setUint16(cursor + 2, 5, false);
        view.setUint32(cursor + 4, 1, false);
        view.setUint32(cursor + 8, dataCursor, false);
        view.setUint32(dataCursor, entry.num, false);
        view.setUint32(dataCursor + 4, entry.den, false);
        dataCursor += 8;
      } else {
        const encoded = encodeAscii(entry.value);
        view.setUint16(cursor + 2, 2, false);
        view.setUint32(cursor + 4, encoded.length, false);

        if (encoded.length <= 4) {
          tiff.set(encoded, cursor + 8);
        } else {
          view.setUint32(cursor + 8, dataCursor, false);
          tiff.set(encoded, dataCursor);
          dataCursor += encoded.length + (encoded.length % 2);
        }
      }

      cursor += 12;
    }

    view.setUint32(cursor, 0, false);
  };

  writeIfd(ifd0Offset, ifd0DataOffset, ifd0Entries);
  writeIfd(exifIfdOffset, exifDataOffset, exifEntries);

  const app1Length = 2 + 6 + tiff.byteLength;
  const segment = new Uint8Array(2 + app1Length);
  const segView = new DataView(segment.buffer);
  segment[0] = 0xff;
  segment[1] = 0xe1;
  segView.setUint16(2, app1Length, false);
  segment[4] = 0x45; // E
  segment[5] = 0x78; // x
  segment[6] = 0x69; // i
  segment[7] = 0x66; // f
  segment[8] = 0x00;
  segment[9] = 0x00;
  segment.set(tiff, 10);

  return segment;
};

const buildCommentSegment = (text: string): Uint8Array => {
  const payload = new TextEncoder().encode(text);
  const length = 2 + payload.byteLength;
  const segment = new Uint8Array(2 + length);
  const view = new DataView(segment.buffer);
  segment[0] = 0xff;
  segment[1] = 0xfe;
  view.setUint16(2, length, false);
  segment.set(payload, 4);

  return segment;
};

const stripExistingExifSegments = (jpeg: Uint8Array): Uint8Array => {
  if (jpeg.byteLength < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) {
    throw new Error("Source asset is not a valid JPEG");
  }

  const kept: Array<Uint8Array> = [];
  let offset = 2;

  while (offset + 4 <= jpeg.byteLength) {
    if (jpeg[offset] !== 0xff) {
      kept.push(jpeg.subarray(offset));
      break;
    }

    const marker = jpeg[offset + 1]!;

    if (marker === 0xda || marker === 0xd9) {
      kept.push(jpeg.subarray(offset));
      break;
    }

    const segLength = (jpeg[offset + 2]! << 8) | jpeg[offset + 3]!;
    const nextOffset = offset + 2 + segLength;

    if (segLength < 2 || nextOffset > jpeg.byteLength) {
      kept.push(jpeg.subarray(offset));
      break;
    }

    // Strip existing APP1 (EXIF/XMP), APP13 (IPTC), and COM segments so seeded EXIF is authoritative.
    if (marker !== 0xe1 && marker !== 0xed && marker !== 0xfe) {
      kept.push(jpeg.subarray(offset, nextOffset));
    }

    offset = nextOffset;
  }

  const totalBodyLength = kept.reduce((sum, part) => sum + part.byteLength, 0);
  const out = new Uint8Array(totalBodyLength);
  let cursor = 0;

  for (const part of kept) {
    out.set(part, cursor);
    cursor += part.byteLength;
  }

  return out;
};

export const prepareSeedJpeg = (
  sourceBytes: Uint8Array,
  opts: {
    readonly seedKey: string;
    readonly exif: SeedPhotoExif | null;
  },
): Uint8Array => {
  const body = stripExistingExifSegments(sourceBytes);
  const parts: Array<Uint8Array> = [new Uint8Array([0xff, 0xd8])];

  if (opts.exif !== null) {
    parts.push(buildExifApp1Segment(opts.exif));
  }

  parts.push(buildCommentSegment(opts.seedKey));
  parts.push(body);

  const totalLength = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const out = new Uint8Array(totalLength);
  let cursor = 0;

  for (const part of parts) {
    out.set(part, cursor);
    cursor += part.byteLength;
  }

  return out;
};

type PreparedUploadItem = {
  readonly topic_id: string;
  readonly photo_id: string;
  readonly upload_url: string;
  readonly content_type: string;
};

type PrepareResponse = {
  readonly items: ReadonlyArray<PreparedUploadItem>;
};

type CommitResponse = {
  readonly committed: ReadonlyArray<{
    readonly submission_id: string;
    readonly topic_id: string;
    readonly photo: {
      readonly id: string;
      readonly thumb_url?: string | undefined;
      readonly view_url?: string | undefined;
    };
  }>;
  readonly rejected: ReadonlyArray<{
    readonly topic_id: string;
    readonly photo_id: string;
    readonly reason: string;
  }>;
};

export const uploadParticipantPhotos = async (opts: {
  readonly apiUrl: string;
  readonly participantId: string;
  readonly guestToken: string;
  readonly items: ReadonlyArray<{ readonly topicId: string; readonly bytes: Uint8Array }>;
}): Promise<CommitResponse["committed"]> => {
  if (opts.items.length === 0) {
    return [];
  }

  const headers = {
    "content-type": "application/json",
    authorization: `Bearer ${opts.guestToken}`,
  };

  const prepareRes = await fetch(`${opts.apiUrl}/portal/uploads/prepare`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      participant_id: opts.participantId,
      items: opts.items.map((item) => ({
        topic_id: item.topicId,
        content_type: "image/jpeg",
        byte_size: item.bytes.byteLength,
      })),
    }),
  });

  if (!prepareRes.ok) {
    const body = await prepareRes.text();
    throw new Error(`Upload prepare failed (${prepareRes.status}): ${body}`);
  }

  // SAFETY: response comes from the local Blikka API /portal/uploads/prepare endpoint.
  const prepared = (await prepareRes.json()) as PrepareResponse;
  const bytesByTopic = new Map(opts.items.map((item) => [item.topicId, item.bytes]));

  await Promise.all(
    prepared.items.map(async (slot) => {
      const bytes = bytesByTopic.get(slot.topic_id);

      if (!bytes) {
        throw new Error(`Missing bytes for topic ${slot.topic_id}`);
      }

      const putRes = await fetch(slot.upload_url, {
        method: "PUT",
        headers: { "content-type": slot.content_type },
        body: bytes,
      });

      if (!putRes.ok) {
        const body = await putRes.text();
        throw new Error(`R2 PUT failed (${putRes.status}) for ${slot.photo_id}: ${body}`);
      }
    }),
  );

  const commitRes = await fetch(`${opts.apiUrl}/portal/uploads/commit`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      participant_id: opts.participantId,
      items: prepared.items.map((slot) => ({
        topic_id: slot.topic_id,
        photo_id: slot.photo_id,
      })),
    }),
  });

  if (!commitRes.ok) {
    const body = await commitRes.text();
    throw new Error(`Upload commit failed (${commitRes.status}): ${body}`);
  }

  // SAFETY: response comes from the local Blikka API /portal/uploads/commit endpoint.
  const committed = (await commitRes.json()) as CommitResponse;

  if (committed.rejected.length > 0) {
    throw new Error(`Upload commit rejected items: ${JSON.stringify(committed.rejected)}`);
  }

  return committed.committed;
};

export const runWithConcurrency = async <T, R>(
  items: ReadonlyArray<T>,
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<Array<R>> => {
  const results: Array<R> = [];
  let nextIndex = 0;

  const worker = async () => {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      results[current] = await fn(items[current]!, current);
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));

  return results;
};
