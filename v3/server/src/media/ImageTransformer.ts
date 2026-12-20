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

const RequestImageTransformer = Context.Reference<Effect.Effect<ImageTransformer["Service"]>>(
  "blikka/media/RequestImageTransformer",
  {
    defaultValue: () =>
      Effect.die(
        new ImageTransformFailed({
          cause: new Error("ImageTransformer request scope is not initialized; wrap with withImageTransformer"),
        }),
      ),
  },
);

const makeDelegatingTransformer = (
  resolveTarget: Effect.Effect<ImageTransformer["Service"]>,
): ImageTransformer["Service"] =>
  ImageTransformer.of({
    transform: Effect.fn("ImageTransformer.transform")(function* (bytes: Uint8Array, spec: MediaVariantSpec) {
      const target = yield* resolveTarget;

      return yield* target.transform(bytes, spec);
    }),
  });

export class ImageTransformer extends Context.Service<
  ImageTransformer,
  {
    readonly transform: (
      bytes: Uint8Array,
      spec: MediaVariantSpec,
    ) => Effect.Effect<TransformedImage, ImageTransformFailed>;
  }
>()("blikka/media/ImageTransformer") {
  static readonly layer = Layer.sync(ImageTransformer, () =>
    makeDelegatingTransformer(Effect.flatten(RequestImageTransformer)),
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

export const withImageTransformer =
  (images: Cloudflare.Images.ImagesClient) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const runtimeContext = yield* RuntimeContext;

      const service = ImageTransformer.of({
        transform: Effect.fn("ImageTransformer.cloudflareTransform")(function* (
          bytes: Uint8Array,
          spec: MediaVariantSpec,
        ) {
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
            // oxlint-disable-next-line anti-slop/no-reprovide-ambient-service -- withImageTransformer bridges Alchemy RuntimeContext into per-request Cloudflare Images binding
            Effect.provideService(RuntimeContext, runtimeContext),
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
      });

      return yield* Effect.provideService(effect, RequestImageTransformer, Effect.succeed(service));
    });
