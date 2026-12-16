import { expect, test } from "bun:test";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import type { ThumbnailRequest, ThumbnailResponse } from "./thumbnailGeometry.ts";
import {
  coverCropRect,
  generateThumbnails,
  THUMBNAIL_CONCURRENCY,
  THUMBNAIL_SIZE,
  thumbnailResizeOptions,
} from "./thumbnails.ts";

test("coverCropRect centers the crop square and never upscales smaller photos", () => {
  expect(coverCropRect(6000, 4000)).toEqual({
    sx: 1000,
    sy: 0,
    sw: 4000,
    sh: 4000,
    targetSize: THUMBNAIL_SIZE,
  });

  expect(coverCropRect(4000, 6000)).toEqual({
    sx: 0,
    sy: 1000,
    sw: 4000,
    sh: 4000,
    targetSize: THUMBNAIL_SIZE,
  });

  expect(coverCropRect(80, 120)).toEqual({
    sx: 0,
    sy: 20,
    sw: 80,
    sh: 80,
    targetSize: 80,
  });
});

test("thumbnailResizeOptions resizes along the shorter edge and skips small or unknown sizes", () => {
  expect(thumbnailResizeOptions(6000, 4000)).toEqual({ resizeHeight: THUMBNAIL_SIZE, resizeQuality: "medium" });
  expect(thumbnailResizeOptions(4000, 6000)).toEqual({ resizeWidth: THUMBNAIL_SIZE, resizeQuality: "medium" });
  expect(thumbnailResizeOptions(1000, 1000)).toEqual({ resizeWidth: THUMBNAIL_SIZE, resizeQuality: "medium" });
  expect(thumbnailResizeOptions(120, 240)).toBeUndefined();
  expect(thumbnailResizeOptions(null, 4000)).toBeUndefined();
  expect(thumbnailResizeOptions(6000, null)).toBeUndefined();
});

test("generateThumbnails returns an empty stream when given no jobs", async () => {
  const results = await Effect.runPromise(Stream.runCollect(generateThumbnails([])));

  expect([...results]).toEqual([]);
});

test("generateThumbnails bounds worker concurrency, emits small blobs, and terminates the worker", async () => {
  let inFlight = 0;
  let peakInFlight = 0;
  let terminated = 0;

  class FakeWorker {
    private readonly messageListeners = new Set<(event: MessageEvent<ThumbnailResponse>) => void>();

    addEventListener(type: string, listener: (event: MessageEvent<ThumbnailResponse>) => void) {
      if (type === "message") {
        this.messageListeners.add(listener);
      }
    }

    removeEventListener(type: string, listener: (event: MessageEvent<ThumbnailResponse>) => void) {
      if (type === "message") {
        this.messageListeners.delete(listener);
      }
    }

    postMessage(request: ThumbnailRequest) {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);

      const delay = request.id % 2 === 1 ? 12 : 4;

      setTimeout(() => {
        inFlight -= 1;
        const blob = new Blob(["thumb"], { type: "image/jpeg" });

        const event = new MessageEvent<ThumbnailResponse>("message", {
          data: { id: request.id, ok: true, blob },
        });

        for (const listener of this.messageListeners) {
          listener(event);
        }
      }, delay);
    }

    terminate() {
      terminated += 1;
    }
  }

  class FakeOffscreenCanvas {}

  const previous = {
    Worker: globalThis.Worker,
    OffscreenCanvas: globalThis.OffscreenCanvas,
  };

  Object.assign(globalThis, {
    Worker: FakeWorker,
    OffscreenCanvas: FakeOffscreenCanvas,
  });

  try {
    const jobs = Array.from({ length: 6 }, (_, index) => ({
      id: `photo-${index + 1}`,
      file: new File([`raw-${index + 1}`], `IMG_${index + 1}.jpg`, { type: "image/jpeg" }),
      width: 6000,
      height: 4000,
    }));

    const results = [...(await Effect.runPromise(Stream.runCollect(generateThumbnails(jobs))))];

    expect(results).toHaveLength(6);
    expect(peakInFlight).toBeLessThanOrEqual(THUMBNAIL_CONCURRENCY);
    expect(terminated).toBe(1);
    expect(results.map((item) => item.id)).toEqual(jobs.map((job) => job.id));

    for (const item of results) {
      expect(item.url.startsWith("blob:")).toBe(true);
      URL.revokeObjectURL(item.url);
    }
  } finally {
    Object.assign(globalThis, previous);
  }
});

test("generateThumbnails falls back cleanly when Worker is unavailable", async () => {
  const previous = {
    Worker: globalThis.Worker,
    OffscreenCanvas: globalThis.OffscreenCanvas,
  };

  Object.assign(globalThis, {
    Worker: undefined,
    OffscreenCanvas: undefined,
  });

  try {
    const file = new File(["raw-photo"], "IMG_001.jpg", { type: "image/jpeg" });

    const results = [
      ...(await Effect.runPromise(
        Stream.runCollect(generateThumbnails([{ id: "p1", file, width: null, height: null }])),
      )),
    ];

    expect(results).toHaveLength(1);
    expect(results[0]?.id).toBe("p1");
    expect(results[0]?.url.startsWith("blob:")).toBe(true);

    if (results[0]) {
      URL.revokeObjectURL(results[0].url);
    }
  } finally {
    Object.assign(globalThis, previous);
  }
});
