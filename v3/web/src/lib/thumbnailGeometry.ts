// 56px CSS slot at 3x DPR keeps roll thumbnails crisp on high-density mobile screens while staying ~5-10 KB encoded.
export const THUMBNAIL_SIZE = 168;
export const THUMBNAIL_QUALITY = 0.78;

export type CoverCrop = {
  readonly sx: number;
  readonly sy: number;
  readonly sw: number;
  readonly sh: number;
  readonly targetSize: number;
};

export type ThumbnailRequest = {
  readonly id: number;
  readonly file: File;
  readonly size: number;
  readonly quality: number;
  readonly width: number | null;
  readonly height: number | null;
};

export type ThumbnailResponse =
  | { readonly id: number; readonly ok: true; readonly blob: Blob }
  | { readonly id: number; readonly ok: false };

// Centered square crop matching CSS object-cover, never upscaling images smaller than maxSize.
export function coverCropRect(sourceWidth: number, sourceHeight: number, maxSize = THUMBNAIL_SIZE): CoverCrop {
  const safeW = Math.max(1, Math.floor(sourceWidth));
  const safeH = Math.max(1, Math.floor(sourceHeight));
  const side = Math.min(safeW, safeH);
  const sx = Math.floor((safeW - side) / 2);
  const sy = Math.floor((safeH - side) / 2);
  const targetSize = Math.max(1, Math.min(maxSize, side));

  return { sx, sy, sw: side, sh: side, targetSize };
}

// Hints createImageBitmap to downscale the shorter edge to maxSize during decode when dimensions are known.
export function thumbnailResizeOptions(
  width: number | null,
  height: number | null,
  maxSize = THUMBNAIL_SIZE,
): ImageBitmapOptions | undefined {
  if (width === null || height === null || width <= 0 || height <= 0) {
    return undefined;
  }

  if (Math.min(width, height) <= maxSize) {
    return undefined;
  }

  if (width <= height) {
    return { resizeWidth: maxSize, resizeQuality: "medium" };
  }

  return { resizeHeight: maxSize, resizeQuality: "medium" };
}
