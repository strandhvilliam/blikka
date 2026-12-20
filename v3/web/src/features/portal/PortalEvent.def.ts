import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Renderer from "effect/ui/Renderer";
import * as UiSchema from "effect/ui/UiSchema";
import { BallotsQuery } from "@/api/ballots.ts";
import { participantCaller } from "@/api/caller.ts";
import { LiveParticipantContactSheetsQuery } from "@/api/contactSheets.ts";
import { LiveCompetitionQuery, type LiveTopic, LiveTopicsQuery, MyParticipantQuery } from "@/api/live.ts";
import { trustedJson } from "@/api/schema.ts";
import type { SessionUser } from "@/api/session.ts";
import { NowShared } from "@/lib/now.ts";
import mockPhoto1 from "./mock-photos/mock-photo-1.jpg";
import mockPhoto2 from "./mock-photos/mock-photo-2.jpg";
import mockPhoto3 from "./mock-photos/mock-photo-3.jpg";

// mock: stands in for submitted photo files until storage uploads are wired up.
const MOCK_PHOTOS = [mockPhoto1, mockPhoto2, mockPhoto3] as const;

const mockPhotoFor = (index: number) => MOCK_PHOTOS[index % MOCK_PHOTOS.length]!;

export const CarouselTrackRef = Html.ref("CarouselTrack", "div");
export const CarouselThumbRef = Html.ref("CarouselThumb", "button");
export const LightboxTrackRef = Html.ref("LightboxTrack", "div");

export type NumberedTopic = LiveTopic & { readonly number: number };

export type SubmittedItem = {
  readonly topic: NumberedTopic;
  readonly photoUrl: string | null;
};

export const buildSubmittedItems = (topics: ReadonlyArray<LiveTopic>): ReadonlyArray<SubmittedItem> =>
  topics.map((topic, index) => ({
    topic: { ...topic, number: index + 1 },
    photoUrl: topic.status === "done" ? mockPhotoFor(index) : null,
  }));

export const ScrollTrackCommand = Command.make(
  "portal/ScrollTrack",
  {
    args: {
      ref: Renderer.Ref,
      index: Schema.Number,
      behavior: Schema.Literals(["smooth", "instant"]),
    },
  },
  ({ ref, index, behavior }) =>
    Renderer.Refs.use((refs) => refs.lookup(ref)).pipe(
      Effect.flatMap((found) =>
        Option.isNone(found) || !(found.value instanceof HTMLElement)
          ? Effect.void
          : Effect.callback<void>((resume) => {
              const track = found.value;

              track.scrollTo({ left: index * track.clientWidth, behavior });

              if (behavior === "instant") {
                resume(Effect.void);

                return;
              }

              let settled = false;

              const finish = () => {
                if (settled) {
                  return;
                }

                settled = true;
                track.removeEventListener("scrollend", onScrollEnd);
                window.clearTimeout(timer);
                resume(Effect.void);
              };

              const onScrollEnd = () => finish();
              const timer = window.setTimeout(finish, 450);

              track.addEventListener("scrollend", onScrollEnd, { once: true });

              return Effect.sync(() => {
                settled = true;
                track.removeEventListener("scrollend", onScrollEnd);
                window.clearTimeout(timer);
              });
            }),
      ),
    ),
);

export const PortalEventModel = Schema.Struct({
  activeIndex: Schema.Number,
  fit: Schema.Literals(["contain", "cover"]),
  carouselLockTarget: Schema.NullOr(Schema.Number),
  carouselLockGen: Schema.Number,
  inspectingId: Schema.NullOr(Schema.String),
  renderedId: Schema.NullOr(Schema.String),
  chromeVisible: Schema.Boolean,
  lightboxLockTarget: Schema.NullOr(Schema.Number),
  lightboxLockGen: Schema.Number,
});

export type PortalEventModel = typeof PortalEventModel.Type;

export const initialModel = (): PortalEventModel => ({
  activeIndex: 0,
  fit: "contain",
  carouselLockTarget: null,
  carouselLockGen: 0,
  inspectingId: null,
  renderedId: null,
  chromeVisible: true,
  lightboxLockTarget: null,
  lightboxLockGen: 0,
});

export const PortalEventMessage = UiSchema.TaggedEnum({
  ResetState: {},
  ToggledFit: {},
  SelectedCarouselIndex: { index: Schema.Number },
  ScrolledCarouselTrack: { left: Schema.Number },
  MeasuredCarouselTrack: { left: Schema.Number, width: Schema.Number },
  ClearedCarouselLock: { gen: Schema.Number },
  OpenedLightbox: { topicId: Schema.String },
  AlignedLightboxTrack: { index: Schema.Number },
  SelectedLightboxIndex: { index: Schema.Number },
  ScrolledLightboxTrack: { left: Schema.Number },
  MeasuredLightboxTrack: { left: Schema.Number, width: Schema.Number },
  ClearedLightboxLock: { gen: Schema.Number },
  ToggledLightboxChrome: {},
  ClosedLightbox: {},
  SettledLightboxClose: {},
  ClickedDownloadContactSheet: { sheetId: Schema.String },
  ReadyContactSheetDownload: { url: Schema.String, filename: Schema.String },
  FailedDownloadContactSheet: {},
});

export const PortalEventPageDef = Html.component({
  name: "PortalEventPage",
  props: Schema.Struct({
    slug: Schema.String,
    session: trustedJson<SessionUser | null>(),
    email: Schema.optional(Schema.String),
  }),
  model: PortalEventModel,
  message: PortalEventMessage,
  reads: { now: NowShared },
  queries: {
    competition: {
      query: LiveCompetitionQuery,
      args: ({ props }) => ({ slug: props.slug }),
    },
    participant: {
      query: MyParticipantQuery,
      args: ({ props, queries }) =>
        props.session && AsyncResult.isSuccess(queries.competition)
          ? { competitionId: queries.competition.value.id, signedIn: true }
          : undefined,
    },
    topics: {
      query: LiveTopicsQuery,
      args: ({ props, queries }) =>
        props.session && AsyncResult.isSuccess(queries.participant) && queries.participant.value !== null
          ? { participantId: queries.participant.value.id }
          : undefined,
    },
    ballots: {
      query: BallotsQuery,
      args: ({ props, queries }) =>
        props.session &&
        AsyncResult.isSuccess(queries.competition) &&
        AsyncResult.isSuccess(queries.participant) &&
        queries.participant.value !== null
          ? { caller: participantCaller(queries.competition.value.id), competitionId: queries.competition.value.id }
          : undefined,
    },
    contactSheets: {
      query: LiveParticipantContactSheetsQuery,
      args: ({ props, queries }) =>
        props.session && AsyncResult.isSuccess(queries.participant) && queries.participant.value !== null
          ? { participantId: queries.participant.value.id }
          : undefined,
    },
  },
});
