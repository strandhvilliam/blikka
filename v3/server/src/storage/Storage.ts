import * as Cloudflare from "@alchemy.run/cloudflare";
import { RuntimeContext } from "alchemy/RuntimeContext";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

const STAGING_MAX_AGE_SECONDS = 86_400;
const EXPORTS_MAX_AGE_SECONDS = 7 * 86_400;

export const PhotosBucket = Effect.gen(function* () {
  const websiteURL = yield* Config.String("WEBSITE_URL");

  return yield* Cloudflare.R2.Bucket("Photos", {
    cors: [
      {
        id: "website-uploads",
        allowedMethods: ["GET", "PUT", "HEAD"],
        allowedOrigins: [websiteURL],
        allowedHeaders: ["content-type"],
        exposeHeaders: ["etag"],
        maxAgeSeconds: 3600,
      },
    ],
    lifecycleRules: [
      {
        id: "expire-staging",
        enabled: true,
        prefix: "staging/",
        deleteObjectsTransition: { condition: { type: "Age", maxAge: STAGING_MAX_AGE_SECONDS } },
      },
      {
        id: "expire-exports",
        enabled: true,
        prefix: "exports/",
        deleteObjectsTransition: { condition: { type: "Age", maxAge: EXPORTS_MAX_AGE_SECONDS } },
      },
      {
        id: "abort-incomplete-multipart",
        enabled: true,
        abortMultipartUploadsTransition: { condition: { type: "Age", maxAge: STAGING_MAX_AGE_SECONDS } },
      },
    ],
  });
});

export type StoredObject = {
  readonly key: string;
  readonly size: number;
  readonly etag: string;
  readonly contentType: string | undefined;
  readonly uploaded: Date;
};

export type StoredObjectSlice = {
  readonly object: StoredObject;
  readonly bytes: Uint8Array;
};

export type ByteRange = { readonly offset: number; readonly length: number } | { readonly suffix: number };

export type PresignPutOptions = {
  readonly key: string;
  readonly contentType?: string | undefined;
  readonly expiresIn?: number | undefined;
};

export type PresignGetOptions = {
  readonly key: string;
  readonly contentType?: string | undefined;
  readonly contentDisposition?: string | undefined;
  readonly expiresIn?: number | undefined;
};

export type PutOptions = {
  readonly contentType?: string | undefined;
};

export type StorageBindings = {
  readonly bucket: Cloudflare.R2.ReadWriteBucketClient;
  readonly presignPut: (
    request: Cloudflare.R2.PresignPutObjectRequest,
  ) => Effect.Effect<string, Cloudflare.R2.PresignError, RuntimeContext>;
  readonly presignGet: (
    request: Cloudflare.R2.PresignGetObjectRequest,
  ) => Effect.Effect<string, Cloudflare.R2.PresignError, RuntimeContext>;
};

const toStoredObject = (object: Cloudflare.R2.R2Object): StoredObject => ({
  key: object.key,
  size: object.size,
  etag: object.etag,
  contentType: object.httpMetadata?.contentType,
  uploaded: object.uploaded,
});

const sliceRange = (bytes: Uint8Array, range: ByteRange): Uint8Array => {
  if ("suffix" in range) {
    if (range.suffix <= 0) {
      return new Uint8Array(0);
    }

    const start = Math.max(0, bytes.byteLength - range.suffix);

    return bytes.slice(start);
  }

  const start = Math.max(0, range.offset);
  const end = Math.min(bytes.byteLength, start + Math.max(0, range.length));

  return bytes.slice(start, end);
};

const hashBytes = (bytes: Uint8Array): Effect.Effect<string> =>
  // oxlint-disable-next-line enfect/effect-promise-vs-trypromise -- SHA-256 WebCrypto digest is infallible for a Uint8Array
  Effect.promise(async () => {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await crypto.subtle.digest("SHA-256", copy);

    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  });

type MemoryEntry = {
  readonly bytes: Uint8Array;
  readonly etag: string;
  readonly contentType: string | undefined;
  readonly uploaded: Date;
};

const makeMemoryStorage = (): Storage["Service"] => {
  const objects = new Map<string, MemoryEntry>();

  const presignUrl = (method: "put" | "get", key: string, params: Record<string, string | undefined>) => {
    const encodedKey = key.split("/").map(encodeURIComponent).join("/");
    const url = new URL(`http://storage.test/${method}/${encodedKey}`);

    for (const [name, value] of Object.entries(params)) {
      if (value !== undefined) {
        url.searchParams.set(name, value);
      }
    }

    return url.toString();
  };

  return Storage.of({
    presignPut: (options) =>
      Effect.sync(() =>
        presignUrl("put", options.key, {
          contentType: options.contentType,
          expiresIn: options.expiresIn !== undefined ? String(options.expiresIn) : undefined,
        }),
      ),
    presignGet: (options) =>
      Effect.sync(() =>
        presignUrl("get", options.key, {
          contentType: options.contentType,
          contentDisposition: options.contentDisposition,
          expiresIn: options.expiresIn !== undefined ? String(options.expiresIn) : undefined,
        }),
      ),
    head: (key) =>
      Effect.sync(() => {
        const entry = objects.get(key);

        if (entry === undefined) {
          return null;
        }

        return {
          key,
          size: entry.bytes.byteLength,
          etag: entry.etag,
          contentType: entry.contentType,
          uploaded: entry.uploaded,
        };
      }),
    get: (key) =>
      Effect.sync(() => {
        const entry = objects.get(key);

        return entry === undefined ? null : entry.bytes.slice();
      }),
    getRange: (key, range) =>
      Effect.sync(() => {
        const entry = objects.get(key);

        if (entry === undefined) {
          return null;
        }

        return {
          object: {
            key,
            size: entry.bytes.byteLength,
            etag: entry.etag,
            contentType: entry.contentType,
            uploaded: entry.uploaded,
          },
          bytes: sliceRange(entry.bytes, range),
        };
      }),
    put: Effect.fn("Storage.put")(function* (key: string, body: Uint8Array, options?: PutOptions) {
      const bytes = body.slice();
      const etag = yield* hashBytes(bytes);
      const uploaded = new Date();
      const contentType = options?.contentType;

      objects.set(key, { bytes, etag, contentType, uploaded });

      return {
        key,
        size: bytes.byteLength,
        etag,
        contentType,
        uploaded,
      };
    }),
    remove: (keys) =>
      Effect.sync(() => {
        for (const key of keys) {
          objects.delete(key);
        }
      }),
  });
};

export class Storage extends Context.Service<
  Storage,
  {
    readonly presignPut: (options: PresignPutOptions) => Effect.Effect<string>;
    readonly presignGet: (options: PresignGetOptions) => Effect.Effect<string>;
    readonly head: (key: string) => Effect.Effect<StoredObject | null>;
    readonly get: (key: string) => Effect.Effect<Uint8Array | null>;
    readonly getRange: (key: string, range: ByteRange) => Effect.Effect<StoredObjectSlice | null>;
    readonly put: (key: string, body: Uint8Array, options?: PutOptions) => Effect.Effect<StoredObject>;
    readonly remove: (keys: ReadonlyArray<string>) => Effect.Effect<void>;
  }
>()("blikka/storage/Storage") {
  static readonly fromR2 = (bindings: StorageBindings) => Layer.succeed(Storage, makeR2Storage(bindings));

  static readonly memory = () => Layer.sync(Storage, makeMemoryStorage);
}

const runR2Binding = <B, Err>(op: Effect.Effect<B, Err, RuntimeContext>): Effect.Effect<B> =>
  op.pipe(
    // oxlint-disable-next-line effecttsgo/strict-effect-provide -- Alchemy WorkerBridge provides RuntimeContext per event; phantom erases the type requirement
    Effect.provide(RuntimeContext.phantom),
    Effect.orDie,
  );

const makeR2Storage = (bindings: StorageBindings): Storage["Service"] =>
  Storage.of({
    presignPut: Effect.fn("Storage.presignPut")(function* (options: PresignPutOptions) {
      const request: Cloudflare.R2.PresignPutObjectRequest = {
        key: options.key,
        ...(options.contentType !== undefined && { contentType: options.contentType }),
        ...(options.expiresIn !== undefined && { expiresIn: options.expiresIn }),
      };

      return yield* runR2Binding(bindings.presignPut(request));
    }),
    presignGet: Effect.fn("Storage.presignGet")(function* (options: PresignGetOptions) {
      const request: Cloudflare.R2.PresignGetObjectRequest = {
        key: options.key,
        ...(options.contentType !== undefined && { contentType: options.contentType }),
        ...(options.contentDisposition !== undefined && { contentDisposition: options.contentDisposition }),
        ...(options.expiresIn !== undefined && { expiresIn: options.expiresIn }),
      };

      return yield* runR2Binding(bindings.presignGet(request));
    }),
    head: Effect.fn("Storage.head")(function* (key: string) {
      const object = yield* runR2Binding(bindings.bucket.head(key));

      return object === null ? null : toStoredObject(object);
    }),
    get: Effect.fn("Storage.get")(function* (key: string) {
      const object = yield* runR2Binding(bindings.bucket.get(key));

      if (object === null) {
        return null;
      }

      return yield* object.bytes().pipe(Effect.orDie);
    }),
    getRange: Effect.fn("Storage.getRange")(function* (key: string, range: ByteRange) {
      return yield* bindings.bucket.get(key, { range }).pipe(
        // oxlint-disable-next-line effecttsgo/strict-effect-provide -- Alchemy WorkerBridge provides RuntimeContext per event; phantom erases the type requirement
        Effect.provide(RuntimeContext.phantom),
        Effect.matchEffect({
          onSuccess: (object): Effect.Effect<StoredObjectSlice | null> => {
            if (object === null) {
              return Effect.succeed(null);
            }

            return object.bytes().pipe(
              Effect.orDie,
              Effect.map((bytes) => ({ object: toStoredObject(object), bytes })),
            );
          },
          onFailure: (error): Effect.Effect<StoredObjectSlice | null> =>
            // Real R2 rejects range reads on 0-byte objects (416 Range Not Satisfiable); check head before dying.
            runR2Binding(bindings.bucket.head(key)).pipe(
              Effect.flatMap((meta): Effect.Effect<StoredObjectSlice | null> => {
                if (meta === null) {
                  return Effect.succeed(null);
                }

                const outOfBounds = meta.size === 0 || ("offset" in range && range.offset >= meta.size);

                if (outOfBounds) {
                  return Effect.succeed({ object: toStoredObject(meta), bytes: new Uint8Array(0) });
                }

                return Effect.die(error);
              }),
            ),
        }),
      );
    }),
    put: Effect.fn("Storage.put")(function* (key: string, body: Uint8Array, options?: PutOptions) {
      const putOptions =
        options?.contentType !== undefined ? { httpMetadata: { contentType: options.contentType } } : undefined;

      const object = yield* runR2Binding(bindings.bucket.put(key, body, putOptions));

      return toStoredObject(object);
    }),
    remove: Effect.fn("Storage.remove")(function* (keys: ReadonlyArray<string>) {
      if (keys.length === 0) {
        return;
      }

      yield* runR2Binding(bindings.bucket.delete([...keys]));
    }),
  });
