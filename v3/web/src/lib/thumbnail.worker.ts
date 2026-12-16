import {
  coverCropRect,
  type ThumbnailRequest,
  type ThumbnailResponse,
  thumbnailResizeOptions,
} from "./thumbnailGeometry.ts";

const decodeBitmap = async (
  file: File,
  width: number | null,
  height: number | null,
  size: number,
): Promise<ImageBitmap> => {
  const options = thumbnailResizeOptions(width, height, size);

  if (options === undefined) {
    return createImageBitmap(file);
  }

  try {
    return await createImageBitmap(file, options);
  } catch {
    return createImageBitmap(file);
  }
};

const renderThumbnail = async (request: ThumbnailRequest): Promise<Blob | null> => {
  if (globalThis.createImageBitmap === undefined || globalThis.OffscreenCanvas === undefined) {
    return null;
  }

  let bitmap: ImageBitmap;

  try {
    bitmap = await decodeBitmap(request.file, request.width, request.height, request.size);
  } catch {
    return null;
  }

  let canvas: OffscreenCanvas;

  try {
    if (bitmap.width <= 0 || bitmap.height <= 0) {
      return null;
    }

    const crop = coverCropRect(bitmap.width, bitmap.height, request.size);

    canvas = new OffscreenCanvas(crop.targetSize, crop.targetSize);
    const context = canvas.getContext("2d");

    if (!context) {
      return null;
    }

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, crop.targetSize, crop.targetSize);
    context.drawImage(bitmap, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.targetSize, crop.targetSize);
  } finally {
    bitmap.close();
  }

  try {
    return await canvas.convertToBlob({ type: "image/jpeg", quality: request.quality });
  } catch {
    return null;
  }
};

globalThis.addEventListener("message", (event: MessageEvent<ThumbnailRequest>) => {
  const request = event.data;

  void renderThumbnail(request).then((blob) => {
    const response: ThumbnailResponse = blob ? { id: request.id, ok: true, blob } : { id: request.id, ok: false };

    globalThis.postMessage(response);
  });
});
