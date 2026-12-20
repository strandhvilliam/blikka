import { describe, expect, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import type { Submission } from "@/api/participants.ts";
import { CreateRound, type Round, type RoundCreate } from "@/api/rounds.ts";
import { PostToast } from "@/components/ui/toast.ts";
import { PeerVoteContactSheet } from "./PeerVoteContactSheet.ts";

const makeSub = (id: string, participantId: string): Submission => ({
  id,
  participant_id: participantId,
  topic_id: "topic_1",
  created_at: "2026-06-01T10:00:00Z",
  updated_at: "2026-06-01T10:00:00Z",
});

const sampleSubs: ReadonlyArray<Submission> = [
  makeSub("sub_1", "p_1"),
  makeSub("sub_2", "p_2"),
  makeSub("sub_3", "p_3"),
  makeSub("sub_4", "p_4"),
  makeSub("sub_5", "p_5"),
  makeSub("sub_6", "p_6"),
];

const makeRound = (body: Omit<RoundCreate, "competition_id">): Round => ({
  id: "round_peer",
  competition_id: "comp_1",
  name: body.name,
  position: 1,
  voters: body.voters,
  status: "open",
  target: "photo",
  scope: body.scope,
  topic_id: null,
  class_id: null,
  division_id: null,
  source_round_id: null,
  shortlist_size: body.shortlist_size ?? 1,
  ranking: body.ranking ?? "none",
  opened_at: "2026-06-01T10:00:00Z",
  closes_at: null,
  closed_at: null,
  entries: 34,
  eligible_voters: 38,
  voted: 0,
  jurors: [],
  created_at: "2026-06-01T10:00:00Z",
  updated_at: "2026-06-01T10:00:00Z",
});

describe("PeerVoteContactSheet", () => {
  it("renders proof frames with overflow tile, lets organizer pick voting style, and opens voting directly", async () => {
    let submitted: Omit<RoundCreate, "competition_id"> | undefined;

    const TestCreate = CreateRound.toLayer(
      Effect.succeed(({ body }) => {
        submitted = body;

        return Effect.succeed(makeRound(body));
      }),
    );

    const TestToast = PostToast.toLayer(Effect.succeed(() => Effect.void));

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(PeerVoteContactSheet, {
            competitionId: "comp_1",
            themeName: "Golden Hour",
            submissions: sampleSubs,
            totalSubmissions: 34,
            canWrite: true,
          });

          yield* play.expect(Locator.text("+29")).toHaveCount(1);
          yield* play.click(HtmlLocator.role("button", { name: "Pick 1 winner" }));
          yield* play.click(HtmlLocator.role("button", { name: /Rank top N/ }));
          yield* play.click(HtmlLocator.role("button", { name: "Increase picks" }));
          yield* play.click(HtmlLocator.role("button", { name: "Start voting" }));
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer(), TestCreate, TestToast))),
    );

    expect(submitted).toEqual({
      name: "Participant vote",
      voters: "participants",
      scope: "all",
      shortlist_size: 4,
      ranking: "ranked",
      open: true,
      closes_at: null,
    });
  });

  it("renders dashed film slots and disables Start voting when 0 photos have been uploaded", async () => {
    const TestCreate = CreateRound.toLayer(Effect.succeed(() => Effect.die("unused")));
    const TestToast = PostToast.toLayer(Effect.succeed(() => Effect.void));

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(PeerVoteContactSheet, {
            competitionId: "comp_1",
            themeName: "Golden Hour",
            submissions: [],
            totalSubmissions: 0,
            canWrite: true,
          });

          yield* play.expect(Locator.text("Waiting for photos")).toHaveCount(1);
          yield* play.expect(HtmlLocator.role("button", { name: "Start voting" })).toBeDisabled();
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer(), TestCreate, TestToast))),
    );
  });
});
