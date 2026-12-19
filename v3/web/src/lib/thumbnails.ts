import * as Effect from "effect/Effect";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import {
  coverCropRect,
  THUMBNAIL_QUALITY,
  THUMBNAIL_SIZE,
  type ThumbnailRequest,
  type ThumbnailResponse,
  thumbnailResizeOptions,
} from "./thumbnailGeometry.ts";

export { coverCropRect, THUMBNAIL_QUALITY, THUMBNAIL_SIZE, thumbnailResizeOptions };

// Keeps at most two full-resolution decodes alive at once on browsers (like Safari) that ignore createImageBitmap resize hints.
export const THUMBNAIL_CONCURRENCY = 2;

export type ThumbnailJob = {
  readonly id: string;
  readonly file: File;
  readonly width: number | null;
  readonly height: number | null;
};

export type ThumbnailResult = {
  readonly id: string;
  readonly url: string;
};

type WorkerClient = {
  readonly render: (job: ThumbnailJob) => Effect.Effect<Blob | null>;
};

const acquireThumbnailWorker = (): Effect.Effect<WorkerClient | null, never, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.sync(() => {
      if (globalThis.Worker === undefined || globalThis.OffscreenCanvas === undefined) {
        return null;
      }

      let worker: Worker;

      try {
        worker = new Worker(new URL("./thumbnail.worker.ts", import.meta.url), { type: "module" });
      } catch {
        return null;
      }

      let nextRequestId = 1;
      let broken = false;
      const pending = new Map<number, (blob: Blob | null) => void>();

      const failAll = () => {
        broken = true;

        for (const resolve of pending.values()) {
          resolve(null);
        }

        pending.clear();
      };

      const onMessage = (event: MessageEvent<ThumbnailResponse>) => {
        const message = event.data;
        const resolve = pending.get(message.id);

        if (!resolve) {
          return;
        }

        pending.delete(message.id);
        resolve(message.ok ? message.blob : null);
      };

      const onError = () => {
        failAll();
      };

      worker.addEventListener("message", onMessage);
      worker.addEventListener("error", onError);
      worker.addEventListener("messageerror", onError);

      const client: WorkerClient = {
        render: (job) =>
          Effect.callback<Blob | null>((resume) => {
            if (broken) {
              resume(Effect.succeed(null));

              return;
            }

            const id = nextRequestId;

            nextRequestId += 1;

            pending.set(id, (blob) => {
              resume(Effect.succeed(blob));
            });

            const request: ThumbnailRequest = {
              id,
              file: job.file,
              size: THUMBNAIL_SIZE,
              quality: THUMBNAIL_QUALITY,
              width: job.width,
              height: job.height,
            };

            try {
              worker.postMessage(request);
            } catch {
              pending.delete(id);
              failAll();
              resume(Effect.succeed(null));
            }

            return Effect.sync(() => {
              pending.delete(id);
            });
          }),
      };

      return { worker, client, failAll, onMessage, onError };
    }),
    (handle) =>
      Effect.sync(() => {
        if (!handle) {
          return;
        }

        handle.worker.removeEventListener("message", handle.onMessage);
        handle.worker.removeEventListener("error", handle.onError);
        handle.worker.removeEventListener("messageerror", handle.onError);
        handle.failAll();
        handle.worker.terminate();
      }),
  ).pipe(Effect.map((handle) => handle?.client ?? null));

const canvasToJpegBlob = (canvas: HTMLCanvasElement): Promise<Blob | null> =>
  new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", THUMBNAIL_QUALITY);
  });

const decodeMainThreadBitmap = async (job: ThumbnailJob): Promise<ImageBitmap | null> => {
  if (globalThis.createImageBitmap === undefined) {
    return null;
  }

  const options = thumbnailResizeOptions(job.width, job.height, THUMBNAIL_SIZE);

  try {
    return options ? await createImageBitmap(job.file, options) : await createImageBitmap(job.file);
  } catch {
    if (!options) {
      return null;
    }

    try {
      return await createImageBitmap(job.file);
    } catch {
      return null;
    }
  }
};

// Main-thread fallback when Web Workers or OffscreenCanvas are unavailable.
const renderThumbnailOnMainThread = async (job: ThumbnailJob): Promise<Blob | null> => {
  if (globalThis.document === undefined) {
    return null;
  }

  const bitmap = await decodeMainThreadBitmap(job);

  if (bitmap !== null) {
    const canvas = document.createElement("canvas");

    try {
      if (bitmap.width <= 0 || bitmap.height <= 0) {
        return null;
      }

      const crop = coverCropRect(bitmap.width, bitmap.height, THUMBNAIL_SIZE);

      canvas.width = crop.targetSize;
      canvas.height = crop.targetSize;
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

    return canvasToJpegBlob(canvas);
  }

  if (globalThis.Image === undefined) {
    return null;
  }

  const sourceUrl = URL.createObjectURL(job.file);

  try {
    const image = await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();

      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = sourceUrl;
    });

    if (!image || image.naturalWidth <= 0 || image.naturalHeight <= 0) {
      return null;
    }

    const crop = coverCropRect(image.naturalWidth, image.naturalHeight, THUMBNAIL_SIZE);
    const canvas = document.createElement("canvas");

    canvas.width = crop.targetSize;
    canvas.height = crop.targetSize;
    const context = canvas.getContext("2d");

    if (!context) {
      return null;
    }

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, crop.targetSize, crop.targetSize);
    context.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.targetSize, crop.targetSize);

    return await canvasToJpegBlob(canvas);
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
};

const renderThumbnailUrl = (client: WorkerClient | null, job: ThumbnailJob): Effect.Effect<ThumbnailResult> =>
  Effect.gen(function* () {
    const workerBlob = client ? yield* client.render(job) : null;

    if (workerBlob !== null) {
      return { id: job.id, url: URL.createObjectURL(workerBlob) };
    }

    const fallbackBlob = yield* Effect.tryPromise({
      try: () => renderThumbnailOnMainThread(job),
      catch: () => null,
    }).pipe(Effect.orElseSucceed(() => null));

    if (fallbackBlob !== null) {
      return { id: job.id, url: URL.createObjectURL(fallbackBlob) };
    }

    // Last-resort fallback (e.g. formats a browser refuses to decode via canvas, or headless tests).
    return { id: job.id, url: URL.createObjectURL(job.file) };
  });

export const generateThumbnails = (jobs: ReadonlyArray<ThumbnailJob>): Stream.Stream<ThumbnailResult> => {
  if (jobs.length === 0) {
    return Stream.empty;
  }

  return Stream.unwrap(
    Effect.gen(function* () {
      const worker = yield* acquireThumbnailWorker();

      return Stream.fromIterable(jobs).pipe(
        Stream.mapEffect((job) => renderThumbnailUrl(worker, job), {
          concurrency: THUMBNAIL_CONCURRENCY,
        }),
      );
    }),
  );
};
