import * as Cloudflare from "@alchemy.run/cloudflare";
import { RuntimeContext } from "alchemy/RuntimeContext";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import {
  type ByteRange,
  type PresignGetOptions,
  type PresignPutOptions,
  type PutOptions,
  Storage,
  type StoredObject,
  type StoredObjectSlice,
} from "../storage/Storage.ts";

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

const runR2Binding = <B, Err>(op: Effect.Effect<B, Err, RuntimeContext>): Effect.Effect<B> =>
  op.pipe(
    // oxlint-disable-next-line effecttsgo/strict-effect-provide -- Alchemy WorkerBridge provides RuntimeContext per event; phantom erases the type requirement
    Effect.provide(RuntimeContext.phantom),
    Effect.orDie,
  );

export const storageFromR2 = (bindings: StorageBindings): Layer.Layer<Storage> =>
  Layer.succeed(
    Storage,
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
    }),
  );
