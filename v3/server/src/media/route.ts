import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import { isPublicMediaVariant } from "./schemas.ts";
import { MediaService, mediaCacheKeyUrl, parseMediaPath, RequestOrigin } from "./service.ts";

const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";
const FALLBACK_CACHE_CONTROL = "private, max-age=300";

const getDefaultEdgeCache = (): Cache | null => {
  try {
    return caches.default ?? null;
  } catch {
    return null;
  }
};

const readEdgeCache = Effect.fn("MediaRoute.readEdgeCache")(function* (cacheUrl: string) {
  const edgeCache = getDefaultEdgeCache();

  if (edgeCache === null) {
    return null;
  }

  const hit = yield* Effect.tryPromise({
    try: () => edgeCache.match(cacheUrl),
    catch: () => "cache_read_failed" as const,
  }).pipe(Effect.option);

  if (Option.isNone(hit) || hit.value === undefined) {
    return null;
  }

  const cachedResponse = hit.value;
  const contentType = cachedResponse.headers.get("content-type") ?? "image/webp";

  const bytes = yield* Effect.tryPromise({
    try: () => cachedResponse.arrayBuffer().then((buffer) => new Uint8Array(buffer)),
    catch: () => "cache_body_failed" as const,
  }).pipe(Effect.option);

  if (Option.isNone(bytes)) {
    return null;
  }

  return { bytes: bytes.value, contentType };
});

const responseHeadersFor = (contentType: string, cacheControl: string) =>
  contentType === "image/svg+xml"
    ? {
        "cache-control": cacheControl,
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox",
      }
    : {
        "cache-control": cacheControl,
        "x-content-type-options": "nosniff",
      };

const writeEdgeCache = Effect.fn("MediaRoute.writeEdgeCache")(function* (
  cacheUrl: string,
  bytes: Uint8Array,
  contentType: string,
) {
  const edgeCache = getDefaultEdgeCache();

  if (edgeCache === null) {
    return;
  }

  const copy = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  copy.set(bytes);

  const cacheHeaders = new Headers({
    "content-type": contentType,
    "cache-control": IMMUTABLE_CACHE_CONTROL,
    "x-content-type-options": "nosniff",
  });

  if (contentType === "image/svg+xml") {
    cacheHeaders.set("content-security-policy", "default-src 'none'; sandbox");
  }

  const cacheResponse = new Response(copy, {
    status: 200,
    headers: cacheHeaders,
  });

  yield* Effect.tryPromise({
    try: () => edgeCache.put(cacheUrl, cacheResponse),
    catch: () => "cache_write_failed" as const,
  }).pipe(Effect.ignore);
});

export const withRequestOrigin = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R | HttpServerRequest.HttpServerRequest> =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const origin = HttpServerRequest.toURL(request).pipe(Option.map((url) => url.origin));

    return yield* Effect.provideService(effect, RequestOrigin, origin);
  });

export const MediaRoute = HttpRouter.add(
  "GET",
  "/media/*",
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const urlOption = HttpServerRequest.toURL(request);

    if (Option.isNone(urlOption)) {
      return HttpServerResponse.empty({ status: 400 });
    }

    const url = urlOption.value;
    const parsed = parseMediaPath(url.pathname);

    if (parsed === null) {
      return HttpServerResponse.empty({ status: 404 });
    }

    const media = yield* MediaService;

    if (!isPublicMediaVariant(parsed.variant)) {
      const verified = yield* media
        .verify(parsed.variant, parsed.sourceKey, url.searchParams.get("exp"), url.searchParams.get("sig"))
        .pipe(
          Effect.as(true),
          Effect.catchTag("InvalidMediaToken", () => Effect.succeed(false)),
        );

      if (!verified) {
        return HttpServerResponse.empty({ status: 403 });
      }
    }

    const cacheUrl = mediaCacheKeyUrl(parsed.variant, parsed.sourceKey);
    const edgeHit = yield* readEdgeCache(cacheUrl);

    if (edgeHit !== null) {
      return HttpServerResponse.uint8Array(edgeHit.bytes, {
        status: 200,
        contentType: edgeHit.contentType,
        headers: responseHeadersFor(edgeHit.contentType, IMMUTABLE_CACHE_CONTROL),
      });
    }

    const resolved = yield* media.resolve(parsed.variant, parsed.sourceKey).pipe(
      Effect.asSome,
      Effect.catchTag("MediaNotFound", () => Effect.succeedNone),
    );

    if (Option.isNone(resolved)) {
      return HttpServerResponse.empty({ status: 404 });
    }

    const asset = resolved.value;

    if (asset.immutable) {
      yield* writeEdgeCache(asset.cacheUrl, asset.bytes, asset.contentType);
    }

    return HttpServerResponse.uint8Array(asset.bytes, {
      status: 200,
      contentType: asset.contentType,
      headers: responseHeadersFor(
        asset.contentType,
        asset.immutable ? IMMUTABLE_CACHE_CONTROL : FALLBACK_CACHE_CONTROL,
      ),
    });
  }).pipe(Effect.withSpan("MediaRoute.get")),
);
