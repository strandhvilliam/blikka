import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import { type ApiError, trustedJson } from "@/api/client.ts";
import type { LiveCompetition } from "@/api/live.ts";
import { UploadEvent } from "@/api/uploads.ts";
import { ClientPhotoInspectionSchema, readPhotoInspection } from "@/lib/exif.ts";
import { generateThumbnails, type ThumbnailJob } from "@/lib/thumbnails.ts";
import type { LiveView } from "../LivePage.logic.ts";
import { type HandIn, RollPhotoSchema } from "./RollCard.ts";

export const ThumbnailTaskSchema = Schema.Struct({
  topicId: Schema.String,
  photoId: Schema.String,
  file: Schema.instanceOf(File),
  width: Schema.NullOr(Schema.Number),
  height: Schema.NullOr(Schema.Number),
});

export type ThumbnailTask = typeof ThumbnailTaskSchema.Type;

export const ReadyPhotoEntrySchema = Schema.Struct({
  file: Schema.instanceOf(File),
  inspection: ClientPhotoInspectionSchema,
});

export const RollPickAllRef = Html.ref("RollPickAll", "input");

export const RevokeUrlsCommand = Command.make(
  "RollRevokeUrls",
  { args: { urls: Schema.Array(Schema.String) } },
  ({ urls }) =>
    Effect.sync(() => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }

      return Component.noop;
    }),
);

export const RevokeRollUrlsOnUnmount = Mount.make(
  "RollRevokeUrlsOnUnmount",
  { args: { urls: Schema.Array(Schema.String) } },
  (_node: HTMLElement, initialArgs, changes) => {
    let latestUrls: ReadonlyArray<string> = initialArgs.urls;

    return Effect.scoped(
      Effect.gen(function* () {
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            for (const url of latestUrls) {
              URL.revokeObjectURL(url);
            }
          }),
        );

        yield* Stream.runForEach(changes, ({ urls }) =>
          Effect.sync(() => {
            latestUrls = urls;
          }),
        );
      }),
    ).pipe(Effect.as(Component.noop));
  },
);

export const RollMessage = UiSchema.TaggedEnum({
  RequestedChooseMany: { startAt: Schema.NullOr(Schema.String) },
  PickedFiles: { files: Schema.Array(Schema.instanceOf(File)) },
  PhotosReady: {
    startAt: Schema.NullOr(Schema.String),
    entries: Schema.Array(ReadyPhotoEntrySchema),
  },
  ThumbnailReady: {
    topicId: Schema.String,
    photoId: Schema.String,
    url: Schema.String,
  },
  ClearedSlot: { topicId: Schema.String },
  ToggledExpanded: { topicId: Schema.String },
  SelectedInspect: { topicId: Schema.NullOr(Schema.String) },
  SetConfirming: { open: Schema.Boolean },
  ConfirmedHandIn: {},
  UploadEventReceived: { event: UploadEvent },
  UploadFailed: { error: trustedJson<ApiError>() },
  CountdownTicked: { nowMs: Schema.Number },
  CountdownDue: {},
});

const EXIF_READ_CONCURRENCY = 4;

export const ReadPickedExif = Command.make(
  "RollReadPickedExif",
  {
    args: {
      startAt: Schema.NullOr(Schema.String),
      timeZone: Schema.String,
      files: Schema.Array(Schema.instanceOf(File)),
    },
  },
  ({ startAt, timeZone, files }) =>
    Effect.forEach(
      files,
      (file) => readPhotoInspection(file, timeZone).pipe(Effect.map((inspection) => ({ file, inspection }))),
      { concurrency: EXIF_READ_CONCURRENCY },
    ).pipe(Effect.map((entries) => RollMessage.PhotosReady({ startAt, entries }))),
);

export const GenerateRollThumbnails = Command.make(
  "RollGenerateThumbnails",
  {
    stream: true,
    mode: "queue",
    args: { items: Schema.Array(ThumbnailTaskSchema) },
  },
  ({ items }) => {
    const topicByPhotoId = new Map(items.map((item) => [item.photoId, item.topicId]));

    const jobs: ReadonlyArray<ThumbnailJob> = items.map((item) => ({
      id: item.photoId,
      file: item.file,
      width: item.width,
      height: item.height,
    }));

    return generateThumbnails(jobs).pipe(
      Stream.map(({ id, url }) =>
        RollMessage.ThumbnailReady({
          topicId: topicByPhotoId.get(id) ?? "",
          photoId: id,
          url,
        }),
      ),
    );
  },
);

export const RollEvents = UiSchema.TaggedEnum({
  RequestedRefreshTopics: {},
});

export const LiveRollDef = Html.component({
  name: "LiveRoll",
  props: Schema.Struct({
    view: trustedJson<Extract<LiveView, { state: "roll" }>>(),
    competition: trustedJson<LiveCompetition>(),
    participantId: Schema.String,
    name: Schema.String,
    nowMs: Schema.Number,
  }),
  model: Schema.Struct({
    picked: Schema.Record(Schema.String, RollPhotoSchema),
    handedIn: Schema.Record(Schema.String, RollPhotoSchema),
    photoSeq: Schema.Number,
    handing: Schema.NullOr(trustedJson<HandIn>()),
    confirming: Schema.Boolean,
    expandedId: Schema.NullOr(Schema.String),
    inspectingId: Schema.NullOr(Schema.String),
    pickStart: Schema.NullOr(Schema.String),
    tickNow: Schema.Number,
  }),
  message: RollMessage,
  events: RollEvents,
});
