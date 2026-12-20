import { describe, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";
import type { Participant, Submission } from "@/api/participants.ts";
import { SingleEmptyStage, SinglePhotoStage } from "./ParticipantPhotos.ts";
import { ParticipantRail } from "./ParticipantRail.ts";

const sampleSubmission: Submission = {
  id: "sub-1",
  participant_id: "p-1",
  topic_id: "t-1",
  created_at: "2026-06-01T18:20:00Z",
  updated_at: "2026-06-01T18:20:00Z",
  photo: {
    id: "ph-1",
    url: "https://storage.test/get/c-1/p-1/ph-1",
    thumb_url: "https://api.blikka.test/media/thumb/photos/c-1/p-1/ph-1?exp=9999999999&sig=thumb",
    view_url: "https://api.blikka.test/media/view/photos/c-1/p-1/ph-1?exp=9999999999&sig=view",
    content_type: "image/jpeg",
    byte_size: 2_400_000,
    created_at: "2026-06-01T18:20:00Z",
    exif: {
      camera: "Fujifilm X100VI",
      make: "FUJIFILM",
      model: "X100VI",
      lens: null,
      focal_length: 23,
      focal_length_35mm: 35,
      aperture: 2.8,
      shutter_speed: "1/250",
      iso: 400,
      exposure_bias: 0,
      flash: null,
      white_balance: null,
      taken_at: "2026-06-01T18:15:00Z",
      raw_taken_at: null,
      software: null,
      width: 6240,
      height: 4160,
      orientation: 1,
    },
  },
};

const sampleParticipant: Participant = {
  id: "p-1",
  competition_id: "c-1",
  reference: 42,
  first_name: "Ada",
  last_name: "Lovelace",
  email: "ada@example.com",
  class_id: null,
  division_id: null,
  signed_in: true,
  registered_at: "2026-06-01T18:00:00Z",
  terms_accepted_at: "2026-06-01T18:00:00Z",
  organizer_terms_version: null,
  platform_terms_version: "2026-12-21",
  created_at: "2026-06-01T17:55:00Z",
  updated_at: "2026-06-01T18:20:00Z",
  submissions: 1,
  open_until: null,
  last_submitted_at: "2026-06-01T18:20:00Z",
  status: "finished",
  topics: ["done"],
  validation_status: "passed",
  validation_flag_count: 0,
  note: "",
  note_updated_at: null,
  note_updated_by: null,
};

const HarnessMessage = UiSchema.TaggedEnum({
  Noop: {},
});

const SingleTopicHarness = Html.component({
  name: "SingleTopicHarness",
  props: Schema.Struct({
    submitted: Schema.Boolean,
  }),
  model: Schema.Struct({}),
  message: HarnessMessage,
}).make({
  init: () => ({}),
  update: {
    Noop: ($) => $.model,
  },
  view: (h) => {
    const submitted = h.props.submitted;

    const participant: Participant = submitted
      ? sampleParticipant
      : {
          ...sampleParticipant,
          status: "working",
          last_submitted_at: null,
          topics: ["open"],
          validation_status: "none",
        };

    const now = new Date("2026-06-01T18:30:00Z");

    return h.div.children(
      submitted
        ? SinglePhotoStage(h, {
            name: "Street Light",
            submission: sampleSubmission,
            flag: null,
            timeZone: "UTC",
            onOpen: HarnessMessage.Noop(),
          })
        : SingleEmptyStage(h, {
            name: "Street Light",
            status: "open",
            until: new Date("2026-06-01T19:00:00Z"),
            now,
          }),
      ParticipantRail(h, {
        participant,
        reference: "#0042",
        topics: [{ id: "t-1", name: "Street Light" }],
        singleTopic: true,
        singleSubmission: submitted ? sampleSubmission : null,
        offset: 0,
        done: submitted ? 1 : 0,
        missed: 0,
        until: new Date("2026-06-01T19:00:00Z"),
        now,
        live: true,
        timeZone: "UTC",
        competitionClass: null,
        division: null,
        cameras: submitted ? ["Fujifilm X100VI"] : [],
        validationStatus: submitted ? "passed" : "none",
        issues: [],
        canWrite: true,
        overruling: false,
        resendingLink: false,
        note: "",
        noteStatus: "idle",
        contactSheetStyleLabel: "Classic",
        contactSheetStale: false,
        contactSheetsHref: "/dashboard/org/events/comp/contact-sheets",
        contactSheet: null,
        generatingContactSheet: false,
        downloadingContactSheet: false,
        onGenerateContactSheet: HarnessMessage.Noop(),
        onDownloadContactSheet: () => HarnessMessage.Noop(),
        onCopyEmail: HarnessMessage.Noop(),
        onResendLink: HarnessMessage.Noop(),
        onNoteChange: () => HarnessMessage.Noop(),
        onNoteBlur: HarnessMessage.Noop(),
        onNoteRetry: HarnessMessage.Noop(),
        onOverrule: () => HarnessMessage.Noop(),
        onOpenPhoto: () => HarnessMessage.Noop(),
      }),
    );
  },
});

describe("Single-topic participant submission view", () => {
  it("renders the hero stage with inline rail EXIF and single-entry activity copy", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(SingleTopicHarness, { submitted: true });

          yield* play.expect(HtmlLocator.role("button", { name: "Inspect Street Light full size" })).toHaveCount(1);
          yield* play
            .expect(HtmlLocator.role("img", { name: "Street Light" }))
            .toHaveAttribute("src", "https://api.blikka.test/media/view/photos/c-1/p-1/ph-1?exp=9999999999&sig=view");
          yield* play.expect(Locator.text("Fujifilm X100VI")).toHaveCount(1);
          yield* play.expect(Locator.text("35mm")).toHaveCount(1);
          yield* play.expect(Locator.text("f/2.8")).toHaveCount(1);
          yield* play.expect(Locator.text("1/250 s")).toHaveCount(1);
          yield* play.expect(Locator.text("400")).toHaveCount(1);
          yield* play.expect(Locator.text("Uploaded")).toHaveCount(1);
          yield* play.expect(Locator.text("All checks passed")).toHaveCount(1);
          yield* play.expect(Locator.text("Photos 1/1")).toHaveCount(0);
        }),
      ).pipe(Effect.provide(TestHost.layer())),
    );
  });

  it("renders the waiting stage and omits the Photo EXIF section before upload", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(SingleTopicHarness, { submitted: false });

          yield* play.expect(Locator.text("Waiting for upload")).toHaveCount(2);
          yield* play.expect(Locator.text("30 min left")).toHaveCount(2);
          yield* play.expect(Locator.text("Fujifilm X100VI")).toHaveCount(0);
        }),
      ).pipe(Effect.provide(TestHost.layer())),
    );
  });
});
