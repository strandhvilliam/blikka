import * as Effect from "effect/Effect";
import type { DetectedImageType } from "./exifSchema.ts";

const JPEG_MAGIC = [0xff, 0xd8, 0xff] as const;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const TIFF_BIG_ENDIAN = [0x4d, 0x4d, 0x00, 0x2a] as const;
const TIFF_LITTLE_ENDIAN = [0x49, 0x49, 0x2a, 0x00] as const;

// "Exif\0\0" (JPEG APP1, HEIC Exif item, WebP EXIF with prefix)
const EXIF_PREFIX = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00] as const;

// "eXIf" (PNG chunk type)
const PNG_EXIF_CHUNK = [0x65, 0x58, 0x49, 0x66] as const;

// "EXIF" (WebP RIFF chunk FourCC)
const WEBP_EXIF_CHUNK = [0x45, 0x58, 0x49, 0x46] as const;

const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "mif1", "msf1", "heim", "heis", "hevm", "hevs"]);

const matchesBytes = (bytes: Uint8Array, offset: number, signature: ReadonlyArray<number>): boolean => {
  if (offset < 0 || offset + signature.length > bytes.byteLength) {
    return false;
  }

  for (let index = 0; index < signature.length; index++) {
    if (bytes[offset + index] !== signature[index]) {
      return false;
    }
  }

  return true;
};

const readAscii = (bytes: Uint8Array, offset: number, length: number): string => {
  let out = "";

  for (let index = 0; index < length; index++) {
    out += String.fromCharCode(bytes[offset + index] ?? 0);
  }

  return out;
};

const isTiffHeader = (bytes: Uint8Array, offset: number): boolean =>
  matchesBytes(bytes, offset, TIFF_BIG_ENDIAN) || matchesBytes(bytes, offset, TIFF_LITTLE_ENDIAN);

// Scans a partial buffer (a PNG/WebP/HEIC tail slice or an extended JPEG header) for a raw TIFF EXIF payload.
export const extractEmbeddedTiff = (bytes: Uint8Array): Uint8Array | null => {
  for (let index = 0; index + 10 <= bytes.byteLength; index++) {
    if (matchesBytes(bytes, index, EXIF_PREFIX) && isTiffHeader(bytes, index + EXIF_PREFIX.length)) {
      return bytes.subarray(index + EXIF_PREFIX.length);
    }

    // PNG "eXIf" chunk: [4-byte big-endian length]["eXIf"][TIFF bytes]
    if (index >= 4 && matchesBytes(bytes, index, PNG_EXIF_CHUNK) && isTiffHeader(bytes, index + 4)) {
      const length = new DataView(bytes.buffer, bytes.byteOffset + index - 4, 4).getUint32(0, false);
      const start = index + 4;

      return bytes.subarray(start, Math.min(bytes.byteLength, start + length));
    }

    // WebP "EXIF" chunk: ["EXIF"][4-byte little-endian length][TIFF bytes]
    if (
      index + 12 <= bytes.byteLength &&
      matchesBytes(bytes, index, WEBP_EXIF_CHUNK) &&
      isTiffHeader(bytes, index + 8)
    ) {
      const length = new DataView(bytes.buffer, bytes.byteOffset + index + 4, 4).getUint32(0, true);
      const start = index + 8;

      return bytes.subarray(start, Math.min(bytes.byteLength, start + length));
    }
  }

  return null;
};

export const detectImageType = (bytes: Uint8Array): DetectedImageType | null => {
  if (matchesBytes(bytes, 0, JPEG_MAGIC)) {
    return "image/jpeg";
  }

  if (matchesBytes(bytes, 0, PNG_MAGIC)) {
    return "image/png";
  }

  if (bytes.byteLength >= 12 && readAscii(bytes, 0, 4) === "RIFF" && readAscii(bytes, 8, 4) === "WEBP") {
    return "image/webp";
  }

  if (bytes.byteLength >= 12 && readAscii(bytes, 4, 4) === "ftyp") {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const boxSize = Math.min(view.getUint32(0, false), bytes.byteLength);

    if (HEIC_BRANDS.has(readAscii(bytes, 8, 4))) {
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

export const computeHeaderFingerprint = Effect.fn("photos.computeHeaderFingerprint")(function* (
  bytes: Uint8Array,
): Effect.fn.Return<string> {
  // oxlint-disable-next-line enfect/effect-promise-vs-trypromise -- SHA-256 WebCrypto digest is infallible for a valid Uint8Array
  const digest = yield* Effect.promise(() => crypto.subtle.digest("SHA-256", bytes.slice()));
  const view = new Uint8Array(digest);
  let hex = "";

  for (let index = 0; index < view.byteLength; index++) {
    hex += (view[index] ?? 0).toString(16).padStart(2, "0");
  }

  return hex;
});
