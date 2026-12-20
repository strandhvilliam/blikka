import { describe, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import { ClassesQuery } from "@/api/classes.ts";
import { type Competition, CompetitionQuery } from "@/api/competitions.ts";
import { DivisionsQuery } from "@/api/divisions.ts";
import { InviteJuror, JurorsQuery } from "@/api/jurors.ts";
import { type Organization, OrganizationQuery } from "@/api/organizations.ts";
import {
  CloseRound,
  CreateRound,
  DeleteRound,
  OpenRound,
  RemoveRoundEntry,
  ReopenRound,
  type Result,
  ResultsQuery,
  type Round,
  RoundsQuery,
  RoundVotersQuery,
  SetRoundJurors,
  SyncRoundEntries,
  UnlockJurorBallot,
  UpdateRound,
} from "@/api/rounds.ts";
import { TopicsQuery } from "@/api/topics.ts";
import { NowProvider } from "@/components/AppProviders.ts";
import { CopyText, PostToast } from "@/components/ui/toast.ts";
import { RoundWorkspace } from "./RoundPage.ts";

const sampleOrganization: Organization = {
  id: "org_1",
  slug: "photo-club",
  name: "Photo Club",
  avatar_url: null,
  role: "owner",
  permissions: ["judging:read", "judging:write"],
  created_at: "2026-05-01T10:00:00Z",
  updated_at: "2026-05-01T10:00:00Z",
};

const sampleCompetition: Competition = {
  id: "comp_1",
  organization_id: "org_1",
  name: "Golden Hour Walk 2026",
  slug: "golden-hour-walk-2026",
  description: "",
  time_zone: "Europe/Stockholm",
  opens_at: "2026-06-01T10:00:00Z",
  closes_at: "2026-06-01T18:00:00Z",
  published_at: "2026-05-01T10:00:00Z",
  topics_in_sequence: false,
  minutes_per_topic: null,
  reference_mode: "assigned",
  reference_prefix: "GH",
  reference_digits: 3,
  validation_rules: [],
  contact_sheet_config: null,
  created_at: "2026-05-01T10:00:00Z",
  updated_at: "2026-05-01T10:00:00Z",
};

const sampleRound: Round = {
  id: "round_1",
  competition_id: "comp_1",
  name: "Participant voting",
  position: 1,
  voters: "participants",
  status: "open",
  target: "photo",
  scope: "all",
  topic_id: null,
  class_id: null,
  division_id: null,
  source_round_id: null,
  shortlist_size: 3,
  ranking: "none",
  opened_at: "2026-06-01T18:00:00Z",
  closes_at: null,
  closed_at: null,
  entries: 4,
  eligible_voters: 20,
  voted: 12,
  jurors: [],
  created_at: "2026-06-01T18:00:00Z",
  updated_at: "2026-06-01T18:00:00Z",
};

const sampleResults: Array<Result> = [
  {
    entry_id: "e1",
    number: 1,
    participant_id: "p1",
    participant_first_name: "Anna",
    participant_last_name: "Lindqvist",
    participant_reference: 1,
    submission_id: "s1",
    thumb_url: "https://media.test/thumb/s1",
    view_url: "https://media.test/view/s1",
    topic_id: null,
    topic_name: null,
    topic_position: null,
    class_id: null,
    division_id: null,
    photo_count: 1,
    picks: 8,
    top_picks: 0,
    juror_votes: [],
  },
  {
    entry_id: "e2",
    number: 2,
    participant_id: "p2",
    participant_first_name: "Erik",
    participant_last_name: "Sjöberg",
    participant_reference: 2,
    submission_id: "s2",
    thumb_url: "https://media.test/thumb/s2",
    view_url: "https://media.test/view/s2",
    topic_id: null,
    topic_name: null,
    topic_position: null,
    class_id: null,
    division_id: null,
    photo_count: 1,
    picks: 6,
    top_picks: 0,
    juror_votes: [],
  },
  {
    entry_id: "e3",
    number: 3,
    participant_id: "p3",
    participant_first_name: "Maja",
    participant_last_name: "Engström",
    participant_reference: 3,
    submission_id: "s3",
    thumb_url: "https://media.test/thumb/s3",
    view_url: "https://media.test/view/s3",
    topic_id: null,
    topic_name: null,
    topic_position: null,
    class_id: null,
    division_id: null,
    photo_count: 1,
    picks: 5,
    top_picks: 0,
    juror_votes: [],
  },
  {
    entry_id: "e4",
    number: 4,
    participant_id: "p4",
    participant_first_name: "Oskar",
    participant_last_name: "Berg",
    participant_reference: 4,
    submission_id: "s4",
    thumb_url: "https://media.test/thumb/s4",
    view_url: "https://media.test/view/s4",
    topic_id: null,
    topic_name: null,
    topic_position: null,
    class_id: null,
    division_id: null,
    photo_count: 1,
    picks: 3,
    top_picks: 0,
    juror_votes: [],
  },
];

const TestHarness = Html.component({
  name: "RoundWorkspaceHarness",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    NowProvider(h, {
      key: "now",
      props: { initialNow: Date.parse("2026-06-01T18:30:00Z") },
      view: () =>
        RoundWorkspace(h, {
          key: "round_1",
          props: {
            organizationId: "org_1",
            orgSlug: "photo-club",
            competitionId: "comp_1",
            eventSlug: "golden-hour-walk-2026",
            roundId: "round_1",
            layout: "inline",
          },
          onEmit: {
            FollowupCreated: () => undefined,
            Deleted: () => undefined,
          },
        }),
    }),
});

const queryLayers = Layer.mergeAll(
  OrganizationQuery.toLayer(Effect.succeed(() => Effect.succeed(sampleOrganization))),
  CompetitionQuery.toLayer(Effect.succeed(() => Effect.succeed(sampleCompetition))),
  RoundsQuery.toLayer(Effect.succeed(() => Effect.succeed([sampleRound]))),
  ResultsQuery.toLayer(Effect.succeed(() => Effect.succeed(sampleResults))),
  RoundVotersQuery.toLayer(
    Effect.succeed(() => Effect.succeed({ items: [], pagination: { total_count: 0, max_page: 1 } })),
  ),
  JurorsQuery.toLayer(Effect.succeed(() => Effect.succeed([]))),
  TopicsQuery.toLayer(Effect.succeed(() => Effect.succeed([]))),
  ClassesQuery.toLayer(Effect.succeed(() => Effect.succeed([]))),
  DivisionsQuery.toLayer(Effect.succeed(() => Effect.succeed([]))),
  PostToast.toLayer(Effect.succeed(() => Effect.void)),
  CopyText.toLayer(Effect.succeed(() => Effect.succeed(true))),
  CreateRound.toLayer(Effect.succeed(() => Effect.die("unused"))),
  UpdateRound.toLayer(Effect.succeed(() => Effect.die("unused"))),
  OpenRound.toLayer(Effect.succeed(() => Effect.die("unused"))),
  CloseRound.toLayer(Effect.succeed(() => Effect.die("unused"))),
  ReopenRound.toLayer(Effect.succeed(() => Effect.die("unused"))),
  SetRoundJurors.toLayer(Effect.succeed(() => Effect.die("unused"))),
  UnlockJurorBallot.toLayer(Effect.succeed(() => Effect.die("unused"))),
  SyncRoundEntries.toLayer(Effect.succeed(() => Effect.die("unused"))),
  RemoveRoundEntry.toLayer(Effect.succeed(() => Effect.die("unused"))),
  DeleteRound.toLayer(Effect.succeed(() => Effect.die("unused"))),
  InviteJuror.toLayer(Effect.succeed(() => Effect.die("unused"))),
);

describe("RoundWorkspace selection", () => {
  it("supports shift-click range selection, row-body toggles while active, and Escape to clear", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(TestHarness, {});

          yield* play.expect(HtmlLocator.role("region", { name: "Selected entries actions" })).toHaveCount(0);

          const annaCheckbox = HtmlLocator.role("checkbox", { name: "Select Anna Lindqvist" });
          const majaCheckbox = HtmlLocator.role("checkbox", { name: "Select Maja Engström" });

          yield* play.click(annaCheckbox);
          yield* play.expect(HtmlLocator.role("region", { name: "Selected entries actions" })).toHaveCount(1);
          yield* play.expect(Locator.text("1 selected", { exact: true })).toHaveCount(1);
          yield* play.expect(Locator.text("1 selected. Press Escape to clear.")).toHaveCount(1);
          yield* play.expect(annaCheckbox).toBeFocused();

          yield* play.fire(majaCheckbox, "click", {
            button: 0,
            x: 0,
            y: 0,
            shift: true,
            ctrl: false,
            alt: false,
            meta: false,
            pointerId: 1,
          });
          yield* play.expect(Locator.text("3 selected", { exact: true })).toHaveCount(1);

          yield* play.click(Locator.text("Oskar Berg"));
          yield* play.expect(Locator.text("4 selected", { exact: true })).toHaveCount(1);

          yield* play.press("Escape");
          yield* play.expect(HtmlLocator.role("region", { name: "Selected entries actions" })).toHaveCount(0);
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer(), queryLayers))),
    );
  });
});
