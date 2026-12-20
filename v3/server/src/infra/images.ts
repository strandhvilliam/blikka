import type * as Cloudflare from "@alchemy.run/cloudflare";
import { RuntimeContext } from "alchemy/RuntimeContext";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import { ImageTransformer } from "../media/ImageTransformer.ts";
import { ImageTransformFailed, type MediaVariantSpec } from "../media/schemas.ts";

export const imageTransformerFromCloudflare = (images: Cloudflare.Images.ImagesClient): Layer.Layer<ImageTransformer> =>
  Layer.succeed(
    ImageTransformer,
    ImageTransformer.of({
      transform: Effect.fn("ImageTransformer.transform")(function* (bytes: Uint8Array, spec: MediaVariantSpec) {
        const result = yield* images.input(Stream.make(bytes)).pipe(
          Effect.flatMap((transformer) =>
            transformer
              .transform({
                width: spec.maxEdge,
                height: spec.maxEdge,
                fit: "scale-down",
              })
              .output({
                format: spec.format,
                quality: spec.quality,
              }),
          ),
          // oxlint-disable-next-line effecttsgo/strict-effect-provide -- Alchemy WorkerBridge provides RuntimeContext per event; phantom erases the type requirement
          Effect.provide(RuntimeContext.phantom),
          Effect.mapError((cause) => new ImageTransformFailed({ cause })),
        );

        const response = yield* result.response;

        const buffer = yield* Effect.tryPromise({
          try: () => response.arrayBuffer(),
          catch: (cause) => new ImageTransformFailed({ cause }),
        });

        const contentType = yield* result.contentType;

        return {
          bytes: new Uint8Array(buffer),
          contentType,
        };
      }),
    }),
  );
