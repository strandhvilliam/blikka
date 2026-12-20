import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

export const MAX_ORG_AVATAR_BYTES = 5 * 1024 * 1024;

export const ORG_AVATAR_ACCEPT = "image/png,image/webp,image/jpeg,image/svg+xml,.png,.webp,.jpg,.jpeg,.svg";

export type OrgAvatarRasterContentType = "image/png" | "image/webp" | "image/jpeg";

export type OrgAvatarInputContentType = OrgAvatarRasterContentType | "image/svg+xml";

export type PreparedOrgAvatar = {
  readonly file: File;
  readonly contentType: OrgAvatarRasterContentType;
};

export class OrgAvatarPrepError extends Schema.TaggedError<OrgAvatarPrepError>()("OrgAvatarPrepError", {
  reason: Schema.Literals(["unsupported", "too_large", "rasterize_failed"]),
}) {}

export const detectOrgAvatarInputType = (file: File): OrgAvatarInputContentType | null => {
  const mime = file.type.toLowerCase();

  if (mime === "image/png") {
    return "image/png";
  }

  if (mime === "image/webp") {
    return "image/webp";
  }

  if (mime === "image/jpeg" || mime === "image/jpg") {
    return "image/jpeg";
  }

  if (mime === "image/svg+xml") {
    return "image/svg+xml";
  }

  const lower = file.name.toLowerCase();

  if (lower.endsWith(".png")) {
    return "image/png";
  }

  if (lower.endsWith(".webp")) {
    return "image/webp";
  }

  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
    return "image/jpeg";
  }

  if (lower.endsWith(".svg")) {
    return "image/svg+xml";
  }

  return null;
};

const SVG_RASTER_SIZE = 512;

const rasterizeSvgToPng = (file: File): Effect.Effect<File, OrgAvatarPrepError> =>
  Effect.tryPromise({
    try: async () => {
      const objectUrl = URL.createObjectURL(file);

      try {
        const image = await new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error("svg_load_failed"));
          img.src = objectUrl;
        });

        const canvas = document.createElement("canvas");
        canvas.width = SVG_RASTER_SIZE;
        canvas.height = SVG_RASTER_SIZE;

        const ctx = canvas.getContext("2d");

        if (!ctx) {
          throw new Error("canvas_context_unavailable");
        }

        const naturalWidth = image.naturalWidth || SVG_RASTER_SIZE;
        const naturalHeight = image.naturalHeight || SVG_RASTER_SIZE;
        const scale = Math.min(SVG_RASTER_SIZE / naturalWidth, SVG_RASTER_SIZE / naturalHeight);
        const drawWidth = naturalWidth * scale;
        const drawHeight = naturalHeight * scale;
        const dx = (SVG_RASTER_SIZE - drawWidth) / 2;
        const dy = (SVG_RASTER_SIZE - drawHeight) / 2;

        ctx.drawImage(image, dx, dy, drawWidth, drawHeight);

        const blob = await new Promise<Blob | null>((resolve) => {
          canvas.toBlob((result) => resolve(result), "image/png");
        });

        if (!blob) {
          throw new Error("png_encode_failed");
        }

        return new File([blob], "avatar.png", { type: "image/png" });
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    },
    catch: () => new OrgAvatarPrepError({ reason: "rasterize_failed" }),
  });

export const prepareOrgAvatarFile = Effect.fn("orgAvatar.prepare")(function* (
  file: File,
): Effect.fn.Return<PreparedOrgAvatar, OrgAvatarPrepError> {
  const detected = detectOrgAvatarInputType(file);

  if (detected === null) {
    return yield* new OrgAvatarPrepError({ reason: "unsupported" });
  }

  if (file.size > MAX_ORG_AVATAR_BYTES) {
    return yield* new OrgAvatarPrepError({ reason: "too_large" });
  }

  if (detected === "image/svg+xml") {
    const pngFile = yield* rasterizeSvgToPng(file);

    if (pngFile.size > MAX_ORG_AVATAR_BYTES) {
      return yield* new OrgAvatarPrepError({ reason: "too_large" });
    }

    return { file: pngFile, contentType: "image/png" };
  }

  return { file, contentType: detected };
});
