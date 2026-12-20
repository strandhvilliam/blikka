import type * as Cloudflare from "@alchemy.run/cloudflare";
import { RuntimeContext } from "alchemy/RuntimeContext";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import { ImageTransformFailed, type MediaVariantSpec } from "./schemas.ts";

export type TransformedImage = {
  readonly bytes: Uint8Array;
  readonly contentType: string;
};

export class ImageTransformer extends Context.Service<
  ImageTransformer,
  {
    readonly transform: (
      bytes: Uint8Array,
      spec: MediaVariantSpec,
    ) => Effect.Effect<TransformedImage, ImageTransformFailed>;
  }
>()("blikka/media/ImageTransformer") {
  static readonly fromCloudflare = (images: Cloudflare.Images.ImagesClient) =>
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

  static readonly passthrough = Layer.succeed(
    ImageTransformer,
    ImageTransformer.of({
      transform: (bytes: Uint8Array, spec: MediaVariantSpec) =>
        Effect.succeed({ bytes: bytes.slice(), contentType: spec.format }).pipe(
          Effect.withSpan("ImageTransformer.passthrough"),
        ),
    }),
  );
}
