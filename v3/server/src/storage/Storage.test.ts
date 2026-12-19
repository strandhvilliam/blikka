import { expect, test } from "bun:test";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { Storage, StorageError } from "./Storage.ts";

const bytesOf = (text: string) => new TextEncoder().encode(text);
const textOf = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

test("put, head, get, and remove round-trip an object in memory storage", async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const storage = yield* Storage;
      const missingBefore = yield* storage.head("staging/photo.heic");
      const stored = yield* storage.put("staging/photo.heic", bytesOf("hello world"), { contentType: "image/heic" });
      const meta = yield* storage.head("staging/photo.heic");
      const content = yield* storage.get("staging/photo.heic");

      yield* storage.remove(["staging/photo.heic"]);

      const missingAfter = yield* storage.head("staging/photo.heic");

      return { missingBefore, stored, meta, content, missingAfter };
    }).pipe(Effect.provide(Storage.memory())),
  );

  expect(result.missingBefore).toBeNull();
  expect(result.stored.key).toBe("staging/photo.heic");
  expect(result.stored.size).toBe(11);
  expect(result.stored.contentType).toBe("image/heic");
  expect(result.stored.etag.length).toBeGreaterThan(0);
  expect(result.meta).toEqual(result.stored);
  expect(result.content).not.toBeNull();
  expect(textOf(result.content!)).toBe("hello world");
  expect(result.missingAfter).toBeNull();
});

test("getRange reads prefix, middle, clamped, and suffix slices without mutating stored bytes", async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const storage = yield* Storage;
      const source = bytesOf("0123456789");

      yield* storage.put("photos/sample.jpg", source);
      source[0] = 88;

      const head = yield* storage.getRange("photos/sample.jpg", { offset: 0, length: 4 });
      const middle = yield* storage.getRange("photos/sample.jpg", { offset: 3, length: 4 });
      const clamped = yield* storage.getRange("photos/sample.jpg", { offset: 8, length: 50 });
      const suffix = yield* storage.getRange("photos/sample.jpg", { suffix: 3 });
      const oversizedSuffix = yield* storage.getRange("photos/sample.jpg", { suffix: 99 });
      const emptySuffix = yield* storage.getRange("photos/sample.jpg", { suffix: 0 });
      const missing = yield* storage.getRange("photos/missing.jpg", { offset: 0, length: 4 });

      if (head !== null) {
        head.bytes[0] = 90;
      }

      const intact = yield* storage.get("photos/sample.jpg");

      return { head, middle, clamped, suffix, oversizedSuffix, emptySuffix, missing, intact };
    }).pipe(Effect.provide(Storage.memory())),
  );

  expect(result.head?.object.size).toBe(10);
  expect(textOf(result.middle!.bytes)).toBe("3456");
  expect(result.middle?.object.size).toBe(10);
  expect(textOf(result.clamped!.bytes)).toBe("89");
  expect(textOf(result.suffix!.bytes)).toBe("789");
  expect(textOf(result.oversizedSuffix!.bytes)).toBe("0123456789");
  expect(result.emptySuffix!.bytes.byteLength).toBe(0);
  expect(result.missing).toBeNull();
  expect(textOf(result.intact!)).toBe("0123456789");
});

test("presignPut and presignGet encode keys and query options", async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const storage = yield* Storage;

      const putUrl = yield* storage.presignPut({
        key: "staging/comp 1/photo.heic",
        contentType: "image/heic",
        expiresIn: 900,
      });

      const getUrl = yield* storage.presignGet({
        key: "photos/comp 1/photo.heic",
        contentDisposition: 'attachment; filename="photo.heic"',
        expiresIn: 300,
      });

      return { putUrl: new URL(putUrl), getUrl: new URL(getUrl) };
    }).pipe(Effect.provide(Storage.memory())),
  );

  expect(result.putUrl.pathname).toBe("/put/staging/comp%201/photo.heic");
  expect(result.putUrl.searchParams.get("contentType")).toBe("image/heic");
  expect(result.putUrl.searchParams.get("expiresIn")).toBe("900");

  expect(result.getUrl.pathname).toBe("/get/photos/comp%201/photo.heic");
  expect(result.getUrl.searchParams.get("contentDisposition")).toBe('attachment; filename="photo.heic"');
  expect(result.getUrl.searchParams.get("expiresIn")).toBe("300");
});

test("Storage.layer dies with StorageError when called outside withStorage", async () => {
  const exit = await Effect.runPromiseExit(
    Storage.use((storage) => storage.head("staging/photo.heic")).pipe(Effect.provide(Storage.layer)),
  );

  if (!Exit.isFailure(exit)) {
    throw new Error("expected Storage.layer outside withStorage to fail");
  }

  const defect = Cause.squash(exit.cause);

  expect(defect).toBeInstanceOf(StorageError);
});
