import { describe, expect, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import { InviteJuror, type Juror } from "@/api/jurors.ts";
import { CreateRound, type Round, type RoundCreate, UpdateRound } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { CopyText, PostToast } from "@/components/ui/toast.ts";
import { RoundFormDialog } from "./RoundFormDialog.ts";

const topicFirstLight: Topic = {
  id: "topic_1",
  competition_id: "comp_1",
  sponsor_id: null,
  name: "First Light",
  position: 1,
  opens_at: null,
  closes_at: null,
  submissions: 58,
  created_at: "2026-06-01T10:00:00Z",
  updated_at: "2026-06-01T10:00:00Z",
};

const topicReflections: Topic = {
  id: "topic_2",
  competition_id: "comp_1",
  sponsor_id: null,
  name: "Reflections",
  position: 2,
  opens_at: null,
  closes_at: null,
  submissions: 54,
  created_at: "2026-06-01T10:00:00Z",
  updated_at: "2026-06-01T10:00:00Z",
};

const astrid: Juror = {
  id: "juror_1",
  competition_id: "comp_1",
  name: "Astrid Lind",
  email: "astrid@example.org",
  invited_at: "2026-06-01T10:00:00Z",
  last_seen_at: null,
  rounds: [],
  created_at: "2026-06-01T10:00:00Z",
  updated_at: "2026-06-01T10:00:00Z",
};

const makeCreatedRound = (body: Omit<RoundCreate, "competition_id">): Round => ({
  id: "round_created",
  competition_id: "comp_1",
  name: body.name,
  position: 1,
  voters: body.voters,
  status: body.open ? "open" : "draft",
  target: body.target ?? "photo",
  scope: body.scope,
  topic_id: body.topic_id ?? null,
  class_id: body.class_id ?? null,
  division_id: body.division_id ?? null,
  source_round_id: body.source_round_id ?? null,
  shortlist_size: body.shortlist_size ?? 3,
  ranking: body.ranking ?? "ranked",
  opened_at: body.open ? "2026-06-01T10:00:00Z" : null,
  closes_at: body.closes_at ?? null,
  closed_at: null,
  entries: 58,
  eligible_voters: body.juror_ids?.length ?? 0,
  voted: 0,
  jurors: [],
  created_at: "2026-06-01T10:00:00Z",
  updated_at: "2026-06-01T10:00:00Z",
});

describe("RoundFormDialog", () => {
  it("configures a jury topic round with stepper, inline judge assignment, and open-immediately switch", async () => {
    let submitted: Omit<RoundCreate, "competition_id"> | undefined;

    const TestCreate = CreateRound.toLayer(
      Effect.succeed(({ body }) => {
        submitted = body;

        return Effect.succeed(makeCreatedRound(body));
      }),
    );

    const TestUpdate = UpdateRound.toLayer(Effect.succeed(() => Effect.die("unused")));
    const TestInvite = InviteJuror.toLayer(Effect.succeed(() => Effect.die("unused")));
    const TestToast = PostToast.toLayer(Effect.succeed(() => Effect.void));
    const TestCopy = CopyText.toLayer(Effect.succeed(() => Effect.succeed(true)));

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(RoundFormDialog, {
            competitionId: "comp_1",
            timeZone: "Europe/Stockholm",
            mode: { kind: "create", defaultVoters: "jury" },
            topics: [topicFirstLight, topicReflections],
            classes: [],
            divisions: [],
            jurors: [astrid],
          });

          yield* play.expect(Locator.text("58 photos")).toHaveCount(1);
          yield* play.click(HtmlLocator.role("button", { name: "Increase picks" }));
          yield* play.expect(Locator.text("Rank top 4")).toHaveCount(1);
          yield* play.click(HtmlLocator.role("button", { name: "Assign judge" }));
          yield* play.click(HtmlLocator.role("button", { name: /Astrid Lind/ }));
          yield* play.click(HtmlLocator.role("switch"));
          yield* play.click(HtmlLocator.role("button", { name: "Create & open" }));
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer(), TestCreate, TestUpdate, TestInvite, TestToast, TestCopy))),
    );

    expect(submitted).toEqual({
      name: "1. First Light",
      voters: "jury",
      scope: "topic",
      topic_id: "topic_1",
      class_id: null,
      division_id: null,
      shortlist_size: 4,
      ranking: "ranked",
      open: true,
      closes_at: null,
      juror_ids: ["juror_1"],
    });
  });

  it("streamlines single-topic by-camera events by hiding scope selection and defaulting to open participant vote", async () => {
    let submitted: Omit<RoundCreate, "competition_id"> | undefined;

    const TestCreate = CreateRound.toLayer(
      Effect.succeed(({ body }) => {
        submitted = body;

        return Effect.succeed(makeCreatedRound(body));
      }),
    );

    const TestUpdate = UpdateRound.toLayer(Effect.succeed(() => Effect.die("unused")));
    const TestInvite = InviteJuror.toLayer(Effect.succeed(() => Effect.die("unused")));
    const TestToast = PostToast.toLayer(Effect.succeed(() => Effect.void));
    const TestCopy = CopyText.toLayer(Effect.succeed(() => Effect.succeed(true)));

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(RoundFormDialog, {
            competitionId: "comp_1",
            timeZone: "Europe/Stockholm",
            mode: { kind: "create", defaultVoters: "participants" },
            topics: [topicFirstLight],
            classes: [],
            divisions: [],
            jurors: [],
          });

          yield* play.expect(Locator.text("Judging")).toHaveCount(0);
          yield* play.expect(Locator.text("58 photos")).toHaveCount(1);
          yield* play.click(HtmlLocator.role("button", { name: "Create & open" }));
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer(), TestCreate, TestUpdate, TestInvite, TestToast, TestCopy))),
    );

    expect(submitted).toEqual({
      name: "Participant vote",
      voters: "participants",
      scope: "all",
      topic_id: null,
      class_id: null,
      division_id: null,
      shortlist_size: 1,
      ranking: "none",
      open: true,
      closes_at: null,
    });
  });
});
