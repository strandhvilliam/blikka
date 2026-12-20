import { describe, expect, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as TestHost from "effect/ui/testing/TestHost";
import { InviteJuror, type Juror } from "@/api/jurors.ts";
import { type Round, SetRoundJurors } from "@/api/rounds.ts";
import { CopyText, PostToast } from "@/components/ui/toast.ts";
import { RoundJurorAssignPopover } from "./RoundJurorAssignPopover.ts";

const baseRound: Round = {
  id: "round_1",
  competition_id: "comp_1",
  name: "1. Shadows",
  position: 1,
  voters: "jury",
  status: "draft",
  target: "photo",
  scope: "topic",
  topic_id: "topic_1",
  class_id: null,
  division_id: null,
  source_round_id: null,
  shortlist_size: 3,
  ranking: "ranked",
  opened_at: null,
  closes_at: null,
  closed_at: null,
  entries: 12,
  eligible_voters: 0,
  voted: 0,
  jurors: [],
  created_at: "2026-06-01T10:00:00Z",
  updated_at: "2026-06-01T10:00:00Z",
};

const adam: Juror = {
  id: "juror_1",
  competition_id: "comp_1",
  name: "Adam Lind",
  email: "adam@studio.se",
  invited_at: "2026-06-01T10:00:00Z",
  last_seen_at: null,
  rounds: [],
  created_at: "2026-06-01T10:00:00Z",
  updated_at: "2026-06-01T10:00:00Z",
};

describe("RoundJurorAssignPopover", () => {
  it("opens inline from the round row and assigns an existing judge through SetRoundJurors", async () => {
    let assignedIds: ReadonlyArray<string> | undefined;

    const TestSetJurors = SetRoundJurors.toLayer(
      Effect.succeed(({ jurorIds }) => {
        assignedIds = jurorIds;

        return Effect.succeed(baseRound);
      }),
    );

    const TestInvite = InviteJuror.toLayer(Effect.succeed(() => Effect.die("unused")));
    const TestToast = PostToast.toLayer(Effect.succeed(() => Effect.void));
    const TestCopy = CopyText.toLayer(Effect.succeed(() => Effect.succeed(true)));

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(RoundJurorAssignPopover, {
            competitionId: "comp_1",
            round: baseRound,
            jurors: [adam],
            canWrite: true,
          });

          yield* play.click(HtmlLocator.role("button", { name: "Assign judges to 1. Shadows" }));
          yield* play.click(HtmlLocator.role("button", { name: /Adam Lind/ }));
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer(), TestSetJurors, TestInvite, TestToast, TestCopy))),
    );

    expect(assignedIds).toEqual(["juror_1"]);
  });
});
