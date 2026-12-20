import type { Submission } from "@/api/participants.ts";

// The photo in the lightbox: its topic's place and name, and the submission.
export type Viewing = { position: number; name: string; submission: Submission };

export type PhotoIssue = {
  readonly id: string;
  readonly position: number | null;
  readonly topic: string | null;
  readonly text: string;
  readonly submission: Submission | null;
  readonly overruled: boolean;
};

export type DisplayExif = {
  readonly camera: string | null;
  readonly focal: number | null;
  readonly aperture: string | null;
  readonly shutter: string | null;
  readonly iso: number | null;
  readonly takenAt: Date | null;
  readonly size: string;
  readonly format: string;
  readonly hasExif: boolean;
};

const formatSize = (bytes: number): string =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

const formatMime = (mime: string): string => {
  switch (mime) {
    case "image/jpeg":
      return "JPEG";
    case "image/png":
      return "PNG";
    case "image/webp":
      return "WebP";
    case "image/heic":
    case "image/heif":
      return "HEIC";
    default:
      return mime;
  }
};

export function exifFor(submission: Submission): DisplayExif {
  const photo = submission.photo ?? null;

  if (photo !== null) {
    const exif = photo.exif;
    const takenMs = exif?.taken_at ? Date.parse(exif.taken_at) : Number.NaN;

    return {
      camera: exif?.camera ?? null,
      focal: exif?.focal_length_35mm ?? exif?.focal_length ?? null,
      aperture: exif?.aperture !== null && exif?.aperture !== undefined ? String(exif.aperture) : null,
      shutter: exif?.shutter_speed ?? null,
      iso: exif?.iso ?? null,
      takenAt: Number.isFinite(takenMs) ? new Date(takenMs) : null,
      size: formatSize(photo.byte_size),
      format: formatMime(photo.content_type),
      hasExif: exif !== null,
    };
  }

  return {
    camera: null,
    focal: null,
    aperture: null,
    shutter: null,
    iso: null,
    takenAt: null,
    size: "—",
    format: "—",
    hasExif: false,
  };
}
