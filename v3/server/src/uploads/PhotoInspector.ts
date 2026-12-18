import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Storage } from "../storage/Storage.ts";
import { type DetectedImageType, inspectPhotoSlices, PREFIX_BYTES } from "./inspectPhoto.ts";
import { MAX_PHOTO_BYTES, type PhotoExif } from "./schemas.ts";

export type InspectedPhoto = {
  readonly contentType: DetectedImageType;
  readonly byteSize: number;
  readonly etag: string;
  readonly headerHash: string;
  readonly exif: PhotoExif | null;
};

export type PhotoInspectionFailure = "missing_file" | "too_large" | "unsupported_format";

export type PhotoInspectionResult =
  | { readonly ok: true; readonly photo: InspectedPhoto }
  | { readonly ok: false; readonly reason: PhotoInspectionFailure };

export class PhotoInspector extends Context.Service<
  PhotoInspector,
  {
    readonly inspect: (key: string, timeZone: string) => Effect.Effect<PhotoInspectionResult>;
  }
>()("blikka/uploads/PhotoInspector") {
  static readonly layer = Layer.effect(
    PhotoInspector,
    Effect.gen(function* () {
      const storage = yield* Storage;

      const inspect = Effect.fn("PhotoInspector.inspect")(function* (
        key: string,
        timeZone: string,
      ): Effect.fn.Return<PhotoInspectionResult> {
        const prefix = yield* storage.getRange(key, { offset: 0, length: PREFIX_BYTES });

        if (prefix === null) {
          return { ok: false, reason: "missing_file" };
        }

        const { size, etag } = prefix.object;

        if (size <= 0) {
          return { ok: false, reason: "unsupported_format" };
        }

        if (size > MAX_PHOTO_BYTES) {
          return { ok: false, reason: "too_large" };
        }

        const inspected = yield* inspectPhotoSlices(
          {
            size,
            initialPrefix: prefix.bytes,
            readRange: (offset, length) =>
              storage.getRange(key, { offset, length }).pipe(Effect.map((range) => range?.bytes ?? null)),
            readSuffix: (suffix) => storage.getRange(key, { suffix }).pipe(Effect.map((range) => range?.bytes ?? null)),
          },
          timeZone,
        );

        if (inspected.contentType === null || inspected.headerHash === null) {
          return { ok: false, reason: "unsupported_format" };
        }

        return {
          ok: true,
          photo: {
            contentType: inspected.contentType,
            byteSize: size,
            etag,
            headerHash: inspected.headerHash,
            exif: inspected.exif,
          },
        };
      });

      return PhotoInspector.of({ inspect });
    }),
  );
}
