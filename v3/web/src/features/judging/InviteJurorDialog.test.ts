import { describe, expect, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import { InviteJuror, type Juror, UpdateJuror } from "@/api/jurors.ts";
import { CreateRound, type Round } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { CopyText, PostToast } from "@/components/ui/toast.ts";
import { InviteJurorDialog } from "./InviteJurorDialog.ts";

const topicShadows: Topic = {
  id: "topic_1",
  competition_id: "comp_1",
  sponsor_id: null,
  name: "Shadows",
  position: 1,
  opens_at: null,
  closes_at: null,
  submissions: 4,
  created_at: "2026-06-01T10:00:00Z",
  updated_at: "2026-06-01T10:00:00Z",
};

const makeRound = (id: string, name: string): Round => ({
  id,
  competition_id: "comp_1",
  name,
  position: 1,
  voters: "jury",
  status: "draft",
  target: "photo",
  scope: "topic",
  topic_id: topicShadows.id,
  class_id: null,
  division_id: null,
  source_round_id: null,
  shortlist_size: 3,
  ranking: "ranked",
  opened_at: null,
  closes_at: null,
  closed_at: null,
  entries: 0,
  eligible_voters: 0,
  voted: 0,
  jurors: [],
  created_at: "2026-06-01T10:00:00Z",
  updated_at: "2026-06-01T10:00:00Z",
});

describe("InviteJurorDialog", () => {
  it("quick-creates a topic round inline, invites a link-only judge assigned to it, and shows their shareable link", async () => {
    let createdRoundName: string | undefined;

    let invitedInput:
      | {
          readonly name: string;
          readonly email: string | null | undefined;
          readonly round_ids: ReadonlyArray<string> | undefined;
        }
      | undefined;

    const TestCreateRound = CreateRound.toLayer(
      Effect.succeed(({ body }) => {
        createdRoundName = body.name;

        return Effect.succeed(makeRound("round_new", body.name));
      }),
    );

    const TestInviteJuror = InviteJuror.toLayer(
      Effect.succeed(({ body }) => {
        invitedInput = {
          name: body.name,
          email: body.email,
          round_ids: body.round_ids,
        };

        const juror: Juror = {
          id: "juror_1",
          competition_id: "comp_1",
          name: body.name,
          email: body.email ?? null,
          invited_at: "2026-06-01T10:00:00Z",
          last_seen_at: null,
          created_at: "2026-06-01T10:00:00Z",
          updated_at: "2026-06-01T10:00:00Z",
          rounds: [
            {
              round_id: "round_new",
              round_name: "1. Shadows",
              status: "draft",
              target: "photo",
              shortlist_size: 3,
              ranking: "ranked",
              votes: 0,
              submitted_at: null,
              closes_at: null,
            },
          ],
        };

        return Effect.succeed({ juror, token: "tok_secret_123" });
      }),
    );

    const TestUpdateJuror = UpdateJuror.toLayer(Effect.succeed(() => Effect.die("unused")));
    const TestPostToast = PostToast.toLayer(Effect.succeed(() => Effect.void));
    const TestCopyText = CopyText.toLayer(Effect.succeed(() => Effect.succeed(true)));

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(InviteJurorDialog, {
            competitionId: "comp_1",
            mode: { kind: "invite" },
            rounds: [],
            topics: [topicShadows],
            classes: [],
          });

          yield* play.type(HtmlLocator.role("textbox", { name: "Name" }), "Adam Lind");
          yield* play.click(HtmlLocator.role("button", { name: "1. Shadows" }));
          yield* play.click(HtmlLocator.role("button", { name: "Invite & get link" }));
          yield* play.expect(Locator.text("/judge/tok_secret_123")).toHaveCount(1);
        }),
      ).pipe(
        Effect.provide(
          Layer.mergeAll(
            TestHost.layer(),
            TestCreateRound,
            TestInviteJuror,
            TestUpdateJuror,
            TestPostToast,
            TestCopyText,
          ),
        ),
      ),
    );

    expect(createdRoundName).toBe("1. Shadows");
    expect(invitedInput).toEqual({
      name: "Adam Lind",
      email: null,
      round_ids: ["round_new"],
    });
  });
});
