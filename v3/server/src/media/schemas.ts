import * as Schema from "effect/Schema";

export const MediaVariant = Schema.Literals(["thumb", "view", "sponsor", "sponsor-png", "avatar", "avatar-png"]);

export type MediaVariant = typeof MediaVariant.Type;

export type PublicMediaVariant = "sponsor" | "sponsor-png" | "avatar" | "avatar-png";

export const isPublicMediaVariant = (variant: MediaVariant): variant is PublicMediaVariant =>
  variant === "sponsor" || variant === "sponsor-png" || variant === "avatar" || variant === "avatar-png";

export type TransformableMediaVariant = "thumb" | "view" | "sponsor-png" | "avatar" | "avatar-png";

export type MediaVariantSpec = {
  readonly maxEdge: number;
  readonly quality: number;
  readonly format: "image/webp" | "image/png";
  readonly fit: "scale-down" | "cover";
};

export const MEDIA_VARIANT_SPECS: Readonly<Record<TransformableMediaVariant, MediaVariantSpec>> = {
  thumb: { maxEdge: 800, quality: 82, format: "image/webp", fit: "scale-down" },
  view: { maxEdge: 2000, quality: 85, format: "image/webp", fit: "scale-down" },
  "sponsor-png": { maxEdge: 512, quality: 90, format: "image/png", fit: "scale-down" },
  avatar: { maxEdge: 256, quality: 85, format: "image/webp", fit: "cover" },
  "avatar-png": { maxEdge: 512, quality: 90, format: "image/png", fit: "cover" },
};

// Bucketed expiry keeps URLs stable across refetches within the same hour for clean browser caching.
export const MEDIA_URL_TTL_SECONDS = 3_600;
export const MEDIA_URL_BUCKET_SECONDS = 3_600;

export const mediaVariantObjectKey = (variant: TransformableMediaVariant, sourceKey: string): string => {
  const extension = MEDIA_VARIANT_SPECS[variant].format === "image/png" ? "png" : "webp";

  return `variants/${variant}/${sourceKey}.${extension}`;
};

export class ImageTransformFailed extends Schema.TaggedError<ImageTransformFailed>()("ImageTransformFailed", {
  cause: Schema.Defect(),
}) {}

export class InvalidMediaToken extends Schema.TaggedError<InvalidMediaToken>()("InvalidMediaToken", {}) {}

export class MediaNotFound extends Schema.TaggedError<MediaNotFound>()("MediaNotFound", {}) {}
