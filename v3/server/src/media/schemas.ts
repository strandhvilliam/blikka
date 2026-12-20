import * as Schema from "effect/Schema";

export const MediaVariant = Schema.Literals(["thumb", "view"]);

export type MediaVariant = typeof MediaVariant.Type;

export type MediaVariantSpec = {
  readonly maxEdge: number;
  readonly quality: number;
  readonly format: "image/webp";
};

export const MEDIA_VARIANT_SPECS: Readonly<Record<MediaVariant, MediaVariantSpec>> = {
  thumb: { maxEdge: 800, quality: 82, format: "image/webp" },
  view: { maxEdge: 2000, quality: 85, format: "image/webp" },
};

// Bucketed expiry keeps URLs stable across refetches within the same hour for clean browser caching.
export const MEDIA_URL_TTL_SECONDS = 3_600;
export const MEDIA_URL_BUCKET_SECONDS = 3_600;

export const mediaVariantObjectKey = (variant: MediaVariant, sourceKey: string): string =>
  `variants/${variant}/${sourceKey}.webp`;

export class ImageTransformFailed extends Schema.TaggedError<ImageTransformFailed>()("ImageTransformFailed", {
  cause: Schema.Defect(),
}) {}

export class InvalidMediaToken extends Schema.TaggedError<InvalidMediaToken>()("InvalidMediaToken", {}) {}

export class MediaNotFound extends Schema.TaggedError<MediaNotFound>()("MediaNotFound", {}) {}
