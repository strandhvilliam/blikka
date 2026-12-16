import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Storage } from "../storage/Storage.ts";
import {
  type DetectedImageType,
  detectImageType,
  extractEmbeddedTiff,
  extractExif,
  hasCameraExif,
  mergeExif,
} from "./inspectPhoto.ts";
import { MAX_PHOTO_BYTES, type PhotoExif } from "./schemas.ts";

const PREFIX_BYTES = 131_072;
const JPEG_EXTENDED_PREFIX_BYTES = 262_144;
const SUFFIX_BYTES = 65_536;

export type InspectedPhoto = {
  readonly contentType: DetectedImageType;
  readonly byteSize: number;
  readonly etag: string;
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

        const contentType = detectImageType(prefix.bytes);

        if (contentType === null) {
          return { ok: false, reason: "unsupported_format" };
        }

        let exif = extractExif(prefix.bytes, timeZone);

        if (!hasCameraExif(exif) && size > PREFIX_BYTES) {
          if (contentType === "image/jpeg") {
            // Large ICC/XMP profiles can push APP1 Exif past 128 KB; scan the next 256 KB without loading pixel data.
            const extended = yield* storage.getRange(key, {
              offset: PREFIX_BYTES,
              length: JPEG_EXTENDED_PREFIX_BYTES,
            });

            const tiff = extended !== null ? extractEmbeddedTiff(extended.bytes) : null;

            if (tiff !== null) {
              exif = mergeExif(exif, extractExif(tiff, timeZone));
            }
          } else {
            // PNG eXIf, WebP EXIF, and trailing HEIC Exif blocks live at the tail; extract the raw TIFF header slice.
            const tail = yield* storage.getRange(key, { suffix: SUFFIX_BYTES });
            const tiff = tail !== null ? extractEmbeddedTiff(tail.bytes) : null;

            if (tiff !== null) {
              exif = mergeExif(exif, extractExif(tiff, timeZone));
            }
          }
        }

        return {
          ok: true,
          photo: {
            contentType,
            byteSize: size,
            etag,
            exif,
          },
        };
      });

      return PhotoInspector.of({ inspect });
    }),
  );
}
