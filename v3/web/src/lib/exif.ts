import { type AllowedContentType, DetectedImageType, MAX_PHOTO_BYTES, PhotoExif } from "@blikka/photos/validate";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

export { type AllowedContentType, DetectedImageType, MAX_PHOTO_BYTES, PhotoExif };

type PhotosExifModule = typeof import("@blikka/photos/exif");

const importPhotosExif = () => import("@blikka/photos/exif");

let photosExifPromise: Promise<PhotosExifModule> | undefined;

const loadPhotosExif = (): Effect.Effect<PhotosExifModule> =>
  // oxlint-disable-next-line enfect/effect-promise-vs-trypromise -- bundled chunk import should die if unavailable
  Effect.promise(() => (photosExifPromise ??= importPhotosExif()));

const CONTENT_TYPES = new Set<string>(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

const EXTENSION_CONTENT_TYPES = new Map<string, AllowedContentType>([
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["webp", "image/webp"],
  ["heic", "image/heic"],
  ["heif", "image/heif"],
]);

export const resolveContentType = (file: Pick<File, "type" | "name">): AllowedContentType | null => {
  const normalized = file.type.toLowerCase().trim();

  if (normalized === "image/jpg") {
    return "image/jpeg";
  }

  if (CONTENT_TYPES.has(normalized)) {
    // SAFETY: CONTENT_TYPES contains only the exact AllowedContentType string literals.
    return normalized as AllowedContentType;
  }

  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";

  return EXTENSION_CONTENT_TYPES.get(extension) ?? null;
};

export const capturedAtMs = (exif: PhotoExif | null): number | null => {
  if (!exif?.taken_at) {
    return null;
  }

  const ms = Date.parse(exif.taken_at);

  return Number.isFinite(ms) ? ms : null;
};

export const ClientPhotoInspectionSchema = Schema.Struct({
  exif: Schema.NullOr(PhotoExif),
  detectedType: Schema.NullOr(DetectedImageType),
  headerHash: Schema.NullOr(Schema.String),
});

export type ClientPhotoInspection = typeof ClientPhotoInspectionSchema.Type;

const readSliceBytes = (file: Blob, start: number, end: number): Effect.Effect<Uint8Array> =>
  Effect.tryPromise({
    try: () => file.slice(start, end).arrayBuffer(),
    catch: () => new Uint8Array(0),
  }).pipe(
    Effect.map((buffer) => new Uint8Array(buffer)),
    Effect.orElseSucceed(() => new Uint8Array(0)),
  );

const defaultTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

// Delegates bounded slice reading (128 KB prefix + optional 256 KB JPEG extension or 64 KB tail)
// to @blikka/photos/exif so browser inspection stays identical to server PhotoInspector.
export const readPhotoInspection = Effect.fn("exif.readPhotoInspection")(function* (
  file: File,
  timeZone: string = defaultTimeZone(),
): Effect.fn.Return<ClientPhotoInspection> {
  if (file.size <= 0) {
    return { exif: null, detectedType: null, headerHash: null };
  }

  const photos = yield* loadPhotosExif();

  const inspected = yield* photos.inspectPhotoSlices(
    {
      size: file.size,
      readRange: (offset, length) => readSliceBytes(file, offset, Math.min(file.size, offset + length)),
      readSuffix: (length) => readSliceBytes(file, Math.max(0, file.size - length), file.size),
    },
    timeZone,
  );

  return {
    exif: inspected.exif,
    detectedType: inspected.contentType,
    headerHash: inspected.headerHash,
  };
});

export const readPhotoExif = Effect.fn("exif.readPhotoExif")(function* (
  file: File,
  timeZone?: string,
): Effect.fn.Return<PhotoExif | null> {
  const inspected = yield* readPhotoInspection(file, timeZone);

  return inspected.exif;
});
