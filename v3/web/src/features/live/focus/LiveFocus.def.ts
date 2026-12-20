import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import { type ApiError, trustedJson } from "@/api/client.ts";
import type { LiveCompetition } from "@/api/live.ts";
import { UploadEvent } from "@/api/uploads.ts";
import {
  capturedAtMs,
  ClientPhotoInspectionSchema,
  DetectedImageType,
  PhotoExif,
  readPhotoInspection,
} from "@/lib/exif.ts";
import type { LiveView, NumberedTopic } from "../LivePage.logic.ts";
import { FocusUploadStateSchema } from "./FocusUpload.logic.ts";

// A picked photo: the file, kept for upload, its object URL preview, and parsed EXIF when available.
export const PhotoSchema = Schema.Struct({
  file: Schema.instanceOf(File),
  url: Schema.String,
  lastModified: Schema.Number,
  delay: Schema.Number,
  exif: Schema.NullOr(PhotoExif),
  detectedType: Schema.NullOr(DetectedImageType),
  headerHash: Schema.NullOr(Schema.String),
});

export type Photo = Schema.Schema.Type<typeof PhotoSchema>;

export const photoOf = (
  file: File,
  delay = 0,
  exif: PhotoExif | null = null,
  detectedType: DetectedImageType | null = null,
  headerHash: string | null = null,
): Photo => ({
  file,
  url: URL.createObjectURL(file),
  lastModified: capturedAtMs(exif) ?? file.lastModified,
  delay,
  exif,
  detectedType,
  headerHash,
});

export const formatExifLine = (exif: PhotoExif | null): string => {
  const aperture = exif?.aperture !== null && exif?.aperture !== undefined ? `f/${exif.aperture}` : "f/—";
  const shutter = exif?.shutter_speed ? `${exif.shutter_speed}s` : "—s";
  const iso = exif?.iso !== null && exif?.iso !== undefined ? `ISO ${exif.iso}` : "ISO —";

  return `${aperture} · ${shutter} · ${iso}`;
};

export const RevokeUrlCommand = Command.make("LiveRevokeObjectUrl", { args: { url: Schema.String } }, ({ url }) =>
  Effect.sync(() => {
    URL.revokeObjectURL(url);

    return Component.noop;
  }),
);

export const RevokeUrlOnUnmount = Mount.make(
  "LiveRevokeUrlOnUnmount",
  { args: { url: Schema.NullOr(Schema.String) } },
  (_node: HTMLElement, initialArgs, changes) => {
    let latestUrl = initialArgs.url;

    return Effect.scoped(
      Effect.gen(function* () {
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            if (latestUrl) {
              URL.revokeObjectURL(latestUrl);
            }
          }),
        );

        yield* Stream.runForEach(changes, ({ url }) =>
          Effect.sync(() => {
            latestUrl = url;
          }),
        );
      }),
    ).pipe(Effect.as(Component.noop));
  },
);

export const MeasureImageDimensions = Mount.makeStream(
  "FocusMeasureImageDimensions",
  { args: { url: Schema.String } },
  (img: HTMLImageElement, initialArgs, changes) =>
    Stream.callback<{ readonly url: string; readonly width: number; readonly height: number }>((queue) =>
      Effect.gen(function* () {
        let currentUrl = initialArgs.url;

        const report = () => {
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            Queue.offerUnsafe(queue, { url: currentUrl, width: img.naturalWidth, height: img.naturalHeight });
          }
        };

        const onLoad = () => report();

        img.addEventListener("load", onLoad);
        report();

        yield* Effect.forkScoped(
          Stream.runForEach(changes, ({ url }) =>
            Effect.sync(() => {
              currentUrl = url;
              report();
            }),
          ),
        );

        yield* Effect.addFinalizer(() => Effect.sync(() => img.removeEventListener("load", onLoad)));
      }),
    ),
);

export const FocusFileInputRef = Html.ref("FocusFileInput", "input");

export const FocusMessage = UiSchema.TaggedEnum({
  OpenedPicker: {},
  PickedFile: { file: Schema.instanceOf(File) },
  ExifLoaded: { url: Schema.String, inspection: ClientPhotoInspectionSchema },
  ClearedPhoto: {},
  ToggledFit: {},
  ImageMeasured: { url: Schema.String, width: Schema.Number, height: Schema.Number },
  ClickedUpload: {},
  UploadSweepTicked: { nowMs: Schema.Number },
  UploadEventReceived: { event: UploadEvent },
  UploadFailed: { error: trustedJson<ApiError>() },
  ConfirmBeatReached: {},
  LeaveBeatReached: {},
  LeaveTransitionFinished: {},
  ToggledPast: { open: Schema.Boolean },
  ClickedReplaceTopic: { topic: trustedJson<NumberedTopic>() },
  CountdownTicked: { nowMs: Schema.Number },
  CountdownDue: {},
});

export const WaitForFocusConfirm = Command.make(
  "FocusUploadWaitConfirm",
  { args: { delayMs: Schema.Number } },
  ({ delayMs }) => Effect.sleep(`${delayMs} millis`).pipe(Effect.as(FocusMessage.ConfirmBeatReached())),
);

export const WaitForFocusLeave = Command.make(
  "FocusUploadWaitLeave",
  { args: { delayMs: Schema.Number } },
  ({ delayMs }) => Effect.sleep(`${delayMs} millis`).pipe(Effect.as(FocusMessage.LeaveBeatReached())),
);

export const WaitForFocusFinish = Command.make(
  "FocusUploadWaitFinish",
  { args: { delayMs: Schema.Number } },
  ({ delayMs }) => Effect.sleep(`${delayMs} millis`).pipe(Effect.as(FocusMessage.LeaveTransitionFinished())),
);

export const uploadSweepSubscription = (active: boolean) =>
  active
    ? Subscription.make("focus-upload-sweep", true, () =>
        Stream.callback<typeof FocusMessage.Type>((queue) =>
          Effect.gen(function* () {
            let frameId: number | null = null;

            const step = () => {
              Queue.offerUnsafe(queue, FocusMessage.UploadSweepTicked({ nowMs: Date.now() }));
              frameId = window.requestAnimationFrame(step);
            };

            frameId = window.requestAnimationFrame(step);

            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                if (frameId !== null) {
                  window.cancelAnimationFrame(frameId);
                  frameId = null;
                }
              }),
            );
          }),
        ),
      )
    : false;

export const ReadFocusExif = Command.make(
  "FocusReadExif",
  { args: { url: Schema.String, file: Schema.instanceOf(File), timeZone: Schema.String } },
  ({ url, file, timeZone }) =>
    readPhotoInspection(file, timeZone).pipe(Effect.map((inspection) => FocusMessage.ExifLoaded({ url, inspection }))),
);

export const FocusEvents = UiSchema.TaggedEnum({
  RequestedUpload: { topic: trustedJson<NumberedTopic>() },
  RequestedRefreshTopics: {},
  UploadActivityChanged: { active: Schema.Boolean },
  UploadCompleted: {},
});

export const LiveFocusDef = Html.component({
  name: "LiveFocus",
  props: Schema.Struct({
    view: trustedJson<Extract<LiveView, { state: "focus" }>>(),
    competition: trustedJson<LiveCompetition>(),
    participantId: Schema.String,
    nowMs: Schema.Number,
  }),
  model: Schema.Struct({
    photo: Schema.NullOr(PhotoSchema),
    dimensions: Schema.NullOr(
      Schema.Struct({
        url: Schema.String,
        width: Schema.Number,
        height: Schema.Number,
      }),
    ),
    fit: Schema.Literals(["cover", "contain"]),
    upload: Schema.NullOr(FocusUploadStateSchema),
    pastOpen: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
    tickNow: Schema.Number,
  }),
  message: FocusMessage,
  events: FocusEvents,
});
