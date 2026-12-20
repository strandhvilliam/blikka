import { expect, test } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { Storage } from "../storage/Storage.ts";
import { ImageTransformer } from "./ImageTransformer.ts";
import { ImageTransformFailed, mediaVariantObjectKey } from "./schemas.ts";
import { MediaService, parseMediaPath, RequestOrigin } from "./service.ts";

const TEST_CONFIG = {
  secret: "test-media-signing-secret-at-least-32-chars",
  baseUrl: "https://api.blikka.test",
};

const SOURCE_KEY = "photos/comp-1/part-1/photo-1";

test("signUrl produces verifiable URLs, respects RequestOrigin, and rejects tampered or expired tokens", async () => {
  const layer = MediaService.layer(TEST_CONFIG).pipe(
    Layer.provide(Layer.mergeAll(Storage.memory(), ImageTransformer.passthrough)),
  );

  await Effect.runPromise(
    Effect.gen(function* () {
      const media = yield* MediaService;

      const signed = yield* media.signUrl("thumb", SOURCE_KEY);
      const parsedUrl = new URL(signed);

      expect(parsedUrl.origin).toBe("https://api.blikka.test");
      expect(parseMediaPath(parsedUrl.pathname)).toEqual({ variant: "thumb", sourceKey: SOURCE_KEY });

      const exp = parsedUrl.searchParams.get("exp");
      const sig = parsedUrl.searchParams.get("sig");

      yield* media.verify("thumb", SOURCE_KEY, exp, sig);

      // Tampering with variant, key, or expiry fails verification.
      const wrongVariant = yield* Effect.flip(media.verify("view", SOURCE_KEY, exp, sig));
      expect(wrongVariant._tag).toBe("InvalidMediaToken");

      const wrongKey = yield* Effect.flip(media.verify("thumb", `${SOURCE_KEY}x`, exp, sig));
      expect(wrongKey._tag).toBe("InvalidMediaToken");

      const expired = yield* Effect.flip(media.verify("thumb", SOURCE_KEY, "1000", sig));
      expect(expired._tag).toBe("InvalidMediaToken");

      // RequestOrigin overrides fallback baseUrl (for dynamic local dev ports).
      const fromRequest = yield* media
        .signUrl("view", SOURCE_KEY)
        .pipe(Effect.provideService(RequestOrigin, Option.some("http://localhost:54321")));

      expect(new URL(fromRequest).origin).toBe("http://localhost:54321");
    }).pipe(Effect.provide(layer)),
  );
});

test("parseMediaPath rejects unsafe paths and unknown variants", () => {
  expect(parseMediaPath("/media/thumb/photos/c1/p1/ph1")).toEqual({
    variant: "thumb",
    sourceKey: "photos/c1/p1/ph1",
  });
  expect(parseMediaPath("/media/avatar/organizations/org-1/asset-1")).toEqual({
    variant: "avatar",
    sourceKey: "organizations/org-1/asset-1",
  });
  expect(parseMediaPath("/media/avatar-png/organizations/org-1/asset-1")).toEqual({
    variant: "avatar-png",
    sourceKey: "organizations/org-1/asset-1",
  });
  expect(parseMediaPath("/media/sponsor/sponsors/org-1/s1/asset-1")).toEqual({
    variant: "sponsor",
    sourceKey: "sponsors/org-1/s1/asset-1",
  });
  expect(parseMediaPath("/media/sponsor-png/sponsors/org-1/s1/asset-1")).toEqual({
    variant: "sponsor-png",
    sourceKey: "sponsors/org-1/s1/asset-1",
  });
  expect(parseMediaPath("/media/sponsor-png/organizations/org-1/asset-1")).toBeNull();
  expect(parseMediaPath("/media/avatar/photos/c1/p1/ph1")).toBeNull();
  expect(parseMediaPath("/media/original/photos/c1/p1/ph1")).toBeNull();
  expect(parseMediaPath("/media/thumb/exports/c1/export.zip")).toBeNull();
  expect(parseMediaPath("/media/thumb/photos/c1/../secret")).toBeNull();
});

test("publicUrl builds unsigned immutable URLs and resolves square avatar variants", async () => {
  const storageLayer = Storage.memory();

  const testLayer = Layer.mergeAll(
    storageLayer,
    MediaService.layer(TEST_CONFIG).pipe(Layer.provide(Layer.mergeAll(storageLayer, ImageTransformer.passthrough))),
  );

  await Effect.runPromise(
    Effect.gen(function* () {
      const storage = yield* Storage;
      const media = yield* MediaService;
      const avatarKey = "organizations/org-1/asset-1";

      const webUrl = yield* media.publicUrl("avatar", avatarKey);
      const socialUrl = yield* media.publicUrl("avatar-png", avatarKey);

      expect(webUrl).toBe("https://api.blikka.test/media/avatar/organizations/org-1/asset-1");
      expect(socialUrl).toBe("https://api.blikka.test/media/avatar-png/organizations/org-1/asset-1");

      yield* storage.put(avatarKey, new Uint8Array([0x89, 0x50, 0x4e, 0x47]), { contentType: "image/png" });

      const resolvedWeb = yield* media.resolve("avatar", avatarKey);
      expect(resolvedWeb.contentType).toBe("image/webp");
      expect(resolvedWeb.immutable).toBe(true);
      expect(yield* storage.get(mediaVariantObjectKey("avatar", avatarKey))).not.toBeNull();

      const resolvedPng = yield* media.resolve("avatar-png", avatarKey);
      expect(resolvedPng.contentType).toBe("image/png");
      expect(resolvedPng.immutable).toBe(true);
      expect(yield* storage.get(mediaVariantObjectKey("avatar-png", avatarKey))).not.toBeNull();

      // Sponsor logos use unsigned public URLs and support lazy scale-down PNG variants for raster logos.
      const rasterSponsorKey = "sponsors/org-1/s1/asset-1";
      const svgSponsorKey = "sponsors/org-1/s1/asset-2";

      expect(yield* media.publicUrl("sponsor", rasterSponsorKey)).toBe(
        "https://api.blikka.test/media/sponsor/sponsors/org-1/s1/asset-1",
      );
      expect(yield* media.publicUrl("sponsor-png", rasterSponsorKey)).toBe(
        "https://api.blikka.test/media/sponsor-png/sponsors/org-1/s1/asset-1",
      );

      yield* storage.put(rasterSponsorKey, new Uint8Array([0x52, 0x49, 0x46, 0x46]), { contentType: "image/webp" });
      yield* storage.put(svgSponsorKey, new TextEncoder().encode("<svg></svg>"), { contentType: "image/svg+xml" });

      const resolvedSponsorPng = yield* media.resolve("sponsor-png", rasterSponsorKey);
      expect(resolvedSponsorPng.contentType).toBe("image/png");
      expect(resolvedSponsorPng.immutable).toBe(true);
      expect(yield* storage.get(mediaVariantObjectKey("sponsor-png", rasterSponsorKey))).not.toBeNull();

      const resolvedSvgPassthrough = yield* media.resolve("sponsor-png", svgSponsorKey);
      expect(resolvedSvgPassthrough.contentType).toBe("image/svg+xml");
      expect(resolvedSvgPassthrough.immutable).toBe(true);
      expect(yield* storage.get(mediaVariantObjectKey("sponsor-png", svgSponsorKey))).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );
});

test("resolve lazily transforms once, persists variant in R2, and reuses it on subsequent calls", async () => {
  let transformCalls = 0;

  const countingTransformer = Layer.succeed(
    ImageTransformer,
    ImageTransformer.of({
      transform: (_bytes, spec) =>
        Effect.sync(() => {
          transformCalls += 1;

          return {
            bytes: new Uint8Array([1, 2, 3, spec.maxEdge % 256]),
            contentType: spec.format,
          };
        }).pipe(Effect.withSpan("TestTransformer.transform")),
    }),
  );

  const storageLayer = Storage.memory();

  const testLayer = Layer.mergeAll(
    storageLayer,
    MediaService.layer(TEST_CONFIG).pipe(Layer.provide(Layer.mergeAll(storageLayer, countingTransformer))),
  );

  await Effect.runPromise(
    Effect.gen(function* () {
      const storage = yield* Storage;
      const media = yield* MediaService;

      const missing = yield* Effect.flip(media.resolve("thumb", SOURCE_KEY));
      expect(missing._tag).toBe("MediaNotFound");

      yield* storage.put(SOURCE_KEY, new Uint8Array([0xff, 0xd8, 0xff]), { contentType: "image/jpeg" });

      const first = yield* media.resolve("thumb", SOURCE_KEY);
      expect(transformCalls).toBe(1);
      expect(first.immutable).toBe(true);
      expect(first.contentType).toBe("image/webp");

      const cachedInR2 = yield* storage.get(mediaVariantObjectKey("thumb", SOURCE_KEY));
      expect(cachedInR2).not.toBeNull();

      // Second request hits the persisted R2 variant without invoking the transformer again.
      const second = yield* media.resolve("thumb", SOURCE_KEY);
      expect(transformCalls).toBe(1);
      expect(second.bytes).toEqual(first.bytes);
      expect(second.immutable).toBe(true);
    }).pipe(Effect.provide(testLayer)),
  );
});

test("resolve falls back to original bytes without poisoning R2 cache when transformation fails", async () => {
  const failingTransformer = Layer.succeed(
    ImageTransformer,
    ImageTransformer.of({
      transform: Effect.fn("FailingTransformer.transform")(function* () {
        return yield* new ImageTransformFailed({ cause: new Error("sharp failed") });
      }),
    }),
  );

  const storageLayer = Storage.memory();

  const testLayer = Layer.mergeAll(
    storageLayer,
    MediaService.layer(TEST_CONFIG).pipe(Layer.provide(Layer.mergeAll(storageLayer, failingTransformer))),
  );

  await Effect.runPromise(
    Effect.gen(function* () {
      const storage = yield* Storage;
      const media = yield* MediaService;
      const original = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

      yield* storage.put(SOURCE_KEY, original, { contentType: "image/jpeg" });

      const resolved = yield* media.resolve("view", SOURCE_KEY);
      expect(resolved.immutable).toBe(false);
      expect(resolved.contentType).toBe("image/jpeg");
      expect(resolved.bytes).toEqual(original);
      expect(yield* storage.get(mediaVariantObjectKey("view", SOURCE_KEY))).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );
});
