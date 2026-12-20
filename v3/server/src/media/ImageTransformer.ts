import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { ImageTransformFailed, MediaVariantSpec } from "./schemas.ts";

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
