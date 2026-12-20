import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Storage } from "../storage/Storage.ts";
import { ImageTransformer } from "./ImageTransformer.ts";
import {
  InvalidMediaToken,
  MEDIA_URL_BUCKET_SECONDS,
  MEDIA_URL_TTL_SECONDS,
  MEDIA_VARIANT_SPECS,
  MediaNotFound,
  MediaVariant,
  mediaVariantObjectKey,
} from "./schemas.ts";

export type MediaServiceConfig = {
  readonly secret: string;
  readonly baseUrl: string;
};

export type ResolvedMedia = {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  readonly immutable: boolean;
  readonly cacheUrl: string;
};

export const RequestOrigin = Context.Reference<Option.Option<string>>("blikka/media/RequestOrigin", {
  defaultValue: () => Option.none(),
});

const SIGNING_PREFIX = "blikka-media-v1:";
const TEXT_ENCODER = new TextEncoder();

const decodeMediaVariant = Schema.decodeUnknownOption(MediaVariant);

const trimTrailingSlash = (url: string): string => url.replace(/\/+$/, "");

const encodePathKey = (key: string): string => key.split("/").map(encodeURIComponent).join("/");

const toBase64Url = (bytes: Uint8Array): string => {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromBase64Url = (input: string): Uint8Array<ArrayBuffer> | null => {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) {
    return null;
  }

  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);

  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));

    for (let index = 0; index < binary.length; index++) {
      bytes[index] = binary.charCodeAt(index);
    }

    return bytes;
  } catch {
    return null;
  }
};

const isSafeSourceKey = (key: string): boolean => {
  if (!key.startsWith("photos/") || key.includes("\0")) {
    return false;
  }

  const segments = key.split("/");

  return segments.every((segment) => segment.length > 0 && segment !== "." && segment !== "..");
};

const signingMessage = (variant: MediaVariant, sourceKey: string, exp: number): Uint8Array<ArrayBuffer> => {
  const raw = TEXT_ENCODER.encode(`${variant}\n${sourceKey}\n${exp}`);
  const buffer = new ArrayBuffer(raw.byteLength);
  const bytes = new Uint8Array(buffer);
  bytes.set(raw);

  return bytes;
};

export const parseMediaPath = (
  pathname: string,
): { readonly variant: MediaVariant; readonly sourceKey: string } | null => {
  if (!pathname.startsWith("/media/")) {
    return null;
  }

  const rest = pathname.slice("/media/".length);
  const slashIndex = rest.indexOf("/");

  if (slashIndex <= 0) {
    return null;
  }

  const variantOpt = decodeMediaVariant(rest.slice(0, slashIndex));

  if (Option.isNone(variantOpt)) {
    return null;
  }

  const encodedSegments = rest.slice(slashIndex + 1).split("/");
  const decodedSegments: Array<string> = [];

  for (const segment of encodedSegments) {
    try {
      decodedSegments.push(decodeURIComponent(segment));
    } catch {
      return null;
    }
  }

  const sourceKey = decodedSegments.join("/");

  if (!isSafeSourceKey(sourceKey)) {
    return null;
  }

  return { variant: variantOpt.value, sourceKey };
};

export const mediaCacheKeyUrl = (variant: MediaVariant, sourceKey: string): string =>
  `https://media-cache.blikka.internal/${variant}/${encodePathKey(sourceKey)}`;

const importHmacKey = (secret: string): Effect.Effect<CryptoKey> => {
  const raw = TEXT_ENCODER.encode(`${SIGNING_PREFIX}${secret}`);
  const keyBytes = new Uint8Array(new ArrayBuffer(raw.byteLength));
  keyBytes.set(raw);

  // oxlint-disable-next-line enfect/effect-promise-vs-trypromise -- WebCrypto HMAC-SHA256 key import is infallible for a non-empty byte buffer
  return Effect.promise(() =>
    crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]),
  );
};

export class MediaService extends Context.Service<
  MediaService,
  {
    readonly signUrl: (variant: MediaVariant, sourceKey: string) => Effect.Effect<string>;
    readonly verify: (
      variant: MediaVariant,
      sourceKey: string,
      exp: string | null,
      sig: string | null,
    ) => Effect.Effect<void, InvalidMediaToken>;
    readonly resolve: (variant: MediaVariant, sourceKey: string) => Effect.Effect<ResolvedMedia, MediaNotFound>;
  }
>()("blikka/media/MediaService") {
  static readonly layer = (config: MediaServiceConfig) =>
    Layer.effect(
      MediaService,
      Effect.gen(function* () {
        const storage = yield* Storage;
        const transformer = yield* ImageTransformer;
        const hmacKey = yield* importHmacKey(config.secret);
        const fallbackBaseUrl = trimTrailingSlash(config.baseUrl);

        const signUrl = Effect.fn("MediaService.signUrl")(function* (variant: MediaVariant, sourceKey: string) {
          const nowMillis = yield* Clock.currentTimeMillis;
          const nowSeconds = Math.floor(nowMillis / 1000);

          const exp =
            Math.ceil((nowSeconds + MEDIA_URL_TTL_SECONDS) / MEDIA_URL_BUCKET_SECONDS) * MEDIA_URL_BUCKET_SECONDS;

          const message = signingMessage(variant, sourceKey, exp);

          // oxlint-disable-next-line enfect/effect-promise-vs-trypromise -- WebCrypto HMAC-SHA256 sign is infallible for an imported key
          const signatureBuffer = yield* Effect.promise(() => crypto.subtle.sign("HMAC", hmacKey, message));
          const sig = toBase64Url(new Uint8Array(signatureBuffer));

          const requestOrigin = yield* RequestOrigin;

          const origin = Option.match(requestOrigin, {
            onNone: () => fallbackBaseUrl,
            onSome: trimTrailingSlash,
          });

          return `${origin}/media/${variant}/${encodePathKey(sourceKey)}?exp=${exp}&sig=${sig}`;
        });

        const verify = Effect.fn("MediaService.verify")(function* (
          variant: MediaVariant,
          sourceKey: string,
          expRaw: string | null,
          sigRaw: string | null,
        ): Effect.fn.Return<void, InvalidMediaToken> {
          if (!isSafeSourceKey(sourceKey) || expRaw === null || sigRaw === null || !/^\d+$/.test(expRaw)) {
            return yield* new InvalidMediaToken();
          }

          const exp = Number.parseInt(expRaw, 10);
          const nowMillis = yield* Clock.currentTimeMillis;
          const nowSeconds = Math.floor(nowMillis / 1000);

          if (!Number.isSafeInteger(exp) || exp < nowSeconds) {
            return yield* new InvalidMediaToken();
          }

          const sigBytes = fromBase64Url(sigRaw);

          if (sigBytes === null) {
            return yield* new InvalidMediaToken();
          }

          const message = signingMessage(variant, sourceKey, exp);

          // oxlint-disable-next-line enfect/effect-promise-vs-trypromise -- WebCrypto HMAC-SHA256 verify is infallible for an imported key
          const valid = yield* Effect.promise(() => crypto.subtle.verify("HMAC", hmacKey, sigBytes, message));

          if (!valid) {
            return yield* new InvalidMediaToken();
          }
        });

        const resolve = Effect.fn("MediaService.resolve")(function* (
          variant: MediaVariant,
          sourceKey: string,
        ): Effect.fn.Return<ResolvedMedia, MediaNotFound> {
          const variantKey = mediaVariantObjectKey(variant, sourceKey);
          const cacheUrl = mediaCacheKeyUrl(variant, sourceKey);

          const cachedVariant = yield* storage.get(variantKey);

          if (cachedVariant !== null) {
            return {
              bytes: cachedVariant,
              contentType: MEDIA_VARIANT_SPECS[variant].format,
              immutable: true,
              cacheUrl,
            };
          }

          const [sourceMeta, sourceBytes] = yield* Effect.all([storage.head(sourceKey), storage.get(sourceKey)], {
            concurrency: 2,
          });

          if (sourceBytes === null) {
            return yield* new MediaNotFound();
          }

          const spec = MEDIA_VARIANT_SPECS[variant];

          const transformed = yield* transformer.transform(sourceBytes, spec).pipe(
            Effect.tapError((error) =>
              Effect.logWarning("MediaService.transformFailed", {
                variant,
                sourceKey,
                error: String(error.cause),
              }),
            ),
            Effect.option,
          );

          if (Option.isNone(transformed)) {
            return {
              bytes: sourceBytes,
              contentType: sourceMeta?.contentType ?? "application/octet-stream",
              immutable: false,
              cacheUrl,
            };
          }

          yield* storage
            .put(variantKey, transformed.value.bytes, { contentType: transformed.value.contentType })
            .pipe(Effect.ignore);

          return {
            bytes: transformed.value.bytes,
            contentType: transformed.value.contentType,
            immutable: true,
            cacheUrl,
          };
        });

        return MediaService.of({ signUrl, verify, resolve });
      }),
    );
}
