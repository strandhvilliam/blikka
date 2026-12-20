export type RasterImageContentType = "image/png" | "image/jpeg" | "image/webp";

export type BrandImageContentType = RasterImageContentType | "image/svg+xml";

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

const isPng = (bytes: Uint8Array): boolean =>
  bytes.byteLength >= PNG_MAGIC.length && PNG_MAGIC.every((byte, index) => bytes[index] === byte);

const isJpeg = (bytes: Uint8Array): boolean =>
  bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

const isWebp = (bytes: Uint8Array): boolean =>
  bytes.byteLength >= 12 &&
  bytes[0] === 0x52 &&
  bytes[1] === 0x49 &&
  bytes[2] === 0x46 &&
  bytes[3] === 0x46 &&
  bytes[8] === 0x57 &&
  bytes[9] === 0x45 &&
  bytes[10] === 0x42 &&
  bytes[11] === 0x50;

const UNSAFE_SVG_PATTERNS: ReadonlyArray<RegExp> = [
  /<\s*script\b/i,
  /<\s*foreignObject\b/i,
  /<\s*(?:iframe|object|embed|applet)\b/i,
  /\bon[a-z]+\s*=/i,
  /javascript\s*:/i,
  /data\s*:\s*text\/html/i,
];

const stripXmlPreamble = (source: string): string => {
  let rest = source.replace(/^\uFEFF/, "").trimStart();

  while (true) {
    if (rest.startsWith("<?")) {
      const end = rest.indexOf("?>");

      if (end === -1) {
        return "";
      }

      rest = rest.slice(end + 2).trimStart();
      continue;
    }

    if (rest.startsWith("<!--")) {
      const end = rest.indexOf("-->");

      if (end === -1) {
        return "";
      }

      rest = rest.slice(end + 3).trimStart();
      continue;
    }

    if (/^<!doctype\b/i.test(rest)) {
      const end = rest.indexOf(">");

      if (end === -1) {
        return "";
      }

      rest = rest.slice(end + 1).trimStart();
      continue;
    }

    return rest;
  }
};

const isSafeSvg = (bytes: Uint8Array): boolean => {
  if (bytes.byteLength < 10) {
    return false;
  }

  const text = new TextDecoder("utf-8").decode(bytes);
  const body = stripXmlPreamble(text);

  if (!/^<svg\b/i.test(body)) {
    return false;
  }

  if (!/<\/svg\s*>\s*$/i.test(body) && !/\/>\s*$/.test(body)) {
    return false;
  }

  for (const pattern of UNSAFE_SVG_PATTERNS) {
    if (pattern.test(body)) {
      return false;
    }
  }

  return true;
};

export const inspectRasterImageBytes = (bytes: Uint8Array): RasterImageContentType | null => {
  if (isPng(bytes)) {
    return "image/png";
  }

  if (isJpeg(bytes)) {
    return "image/jpeg";
  }

  if (isWebp(bytes)) {
    return "image/webp";
  }

  return null;
};

export const inspectBrandImageBytes = (bytes: Uint8Array): BrandImageContentType | null => {
  const raster = inspectRasterImageBytes(bytes);

  if (raster !== null) {
    return raster;
  }

  if (isSafeSvg(bytes)) {
    return "image/svg+xml";
  }

  return null;
};
