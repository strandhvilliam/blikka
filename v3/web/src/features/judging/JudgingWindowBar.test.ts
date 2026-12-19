import { describe, expect, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import { OpenRoundsBatch, type Round, UpdateRoundsWindowBatch } from "@/api/rounds.ts";
import { NowProvider } from "@/components/AppProviders.ts";
import { PostToast } from "@/components/ui/toast.ts";
import { JudgingWindowBar } from "./JudgingWindowBar.ts";

const NOW_MS = Date.parse("2026-12-19T16:00:00.000Z");

const competition: Competition = {
  id: "comp_1",
  organization_id: "org_1",
  slug: "stockholm-fotomaraton",
  name: "Stockholm Fotomaraton",
  description: "",
  time_zone: "Europe/Stockholm",
  published_at: "2026-12-10T10:00:00.000Z",
  opens_at: "2026-12-18T08:00:00.000Z",
  closes_at: "2026-12-18T20:00:00.000Z",
  topics_in_sequence: false,
  minutes_per_topic: null,
  reference_prefix: null,
  reference_digits: null,
  reference_mode: "assigned",
  validation_rules: [],
  created_at: "2026-12-01T09:00:00.000Z",
  updated_at: "2026-12-01T09:00:00.000Z",
};

const makeRound = (overrides: Partial<Round> = {}): Round => ({
  id: "round_1",
  competition_id: "comp_1",
  voters: "jury",
  target: "photo",
  split_by: "topic",
  shortlist_size: 5,
  ranking: "favorite",
  topic_id: null,
  class_id: null,
  division_id: null,
  source_round_id: null,
  entry_ids: null,
  opens_at: "2026-12-19T08:00:00.000Z",
  closes_at: "2026-12-22T16:00:00.000Z",
  entries: 84,
  voted: 11,
  created_at: "2026-12-18T10:00:00.000Z",
  updated_at: "2026-12-19T08:00:00.000Z",
  ...overrides,
});

const HarnessMessage = UiSchema.TaggedEnum({
  OpenedSettings: {},
});

const JudgingWindowBarHarness = Html.component({
  name: "JudgingWindowBarHarness",
  props: Schema.Struct({
    rounds: trustedJson<ReadonlyArray<Round>>(),
    canWrite: Schema.Boolean,
  }),
  model: Schema.Struct({ settingsOpens: Schema.Number }),
  message: HarnessMessage,
}).make({
  init: () => ({ settingsOpens: 0 }),
  update: {
    OpenedSettings: ($) => $.evolve({ settingsOpens: $.model.settingsOpens + 1 }),
  },
  view: (h, model) =>
    NowProvider(h, {
      key: "now",
      props: { initialNow: NOW_MS },
      view: () =>
        h.div.children(
          JudgingWindowBar(h, {
            key: "bar",
            props: { competition, rounds: h.props.rounds, canWrite: h.props.canWrite },
            onEmit: { OpenedSettings: () => HarnessMessage.OpenedSettings() },
          }),
          h.span.children(`Settings opened: ${model.settingsOpens}`),
        ),
    }),
});

const TestToastLayer = PostToast.toLayer(Effect.succeed(() => Effect.void));

describe("JudgingWindowBar", () => {
  it("edits the deadline and closes open rounds through the confirmation dialog", async () => {
    const windowUpdates: Array<{ readonly roundIds: ReadonlyArray<string>; readonly closesAt: string | null }> = [];

    const testLayers = Layer.mergeAll(
      TestHost.layer(),
      TestToastLayer,
      OpenRoundsBatch.toLayer(Effect.succeed(() => Effect.succeed({ opened: 0, skipped: 0 }))),
      UpdateRoundsWindowBatch.toLayer(
        Effect.succeed(({ roundIds, closesAt }) => {
          windowUpdates.push({ roundIds, closesAt });

          return Effect.succeed({ updated: roundIds.length, failed: 0 });
        }),
      ),
    );

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(JudgingWindowBarHarness, {
            rounds: [makeRound()],
            canWrite: true,
          });

          yield* play.expect(Locator.text("Judging is open")).toHaveCount(1);
          yield* play.expect(Locator.text("3d left")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("button", { name: "Edit deadline" }));
          yield* play.click(HtmlLocator.role("button", { name: /Extend \+24 hours/ }));

          expect(windowUpdates).toEqual([{ roundIds: ["round_1"], closesAt: "2026-12-23T16:00:00.000Z" }]);

          yield* play.click(HtmlLocator.role("button", { name: "Close now" }));
          yield* play.expect(HtmlLocator.role("alertdialog")).toHaveCount(1);
          yield* play.click(HtmlLocator.role("button", { name: "Close judging" }));

          expect(windowUpdates).toHaveLength(2);
          expect(windowUpdates[1]?.roundIds).toEqual(["round_1"]);
          expect(windowUpdates[1]?.closesAt).not.toBeNull();

          yield* play.click(HtmlLocator.role("button", { name: "Judging settings" }));
          yield* play.expect(Locator.text("Settings opened: 1")).toHaveCount(1);
        }),
      ).pipe(Effect.provide(testLayers)),
    );
  });

  it("opens draft rounds and reopens closed rounds", async () => {
    const openedBatches: Array<ReadonlyArray<string>> = [];
    const reopenedBatches: Array<{ readonly roundIds: ReadonlyArray<string>; readonly closesAt: string | null }> = [];

    const testLayers = Layer.mergeAll(
      TestHost.layer(),
      TestToastLayer,
      OpenRoundsBatch.toLayer(
        Effect.succeed(({ roundIds }) => {
          openedBatches.push(roundIds);

          return Effect.succeed({ opened: roundIds.length, skipped: 0 });
        }),
      ),
      UpdateRoundsWindowBatch.toLayer(
        Effect.succeed(({ roundIds, closesAt }) => {
          reopenedBatches.push({ roundIds, closesAt });

          return Effect.succeed({ updated: roundIds.length, failed: 0 });
        }),
      ),
    );

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const draftPlay = yield* HtmlPlay.make(JudgingWindowBarHarness, {
            rounds: [makeRound({ id: "draft_1", opens_at: null, closes_at: null })],
            canWrite: true,
          });

          yield* draftPlay.expect(Locator.text("Judging is in draft")).toHaveCount(1);
          yield* draftPlay.click(HtmlLocator.role("button", { name: "Open judging" }));
          expect(openedBatches).toEqual([["draft_1"]]);

          const closedPlay = yield* HtmlPlay.make(JudgingWindowBarHarness, {
            rounds: [makeRound({ id: "closed_1", closes_at: "2026-12-19T12:00:00.000Z" })],
            canWrite: true,
          });

          yield* closedPlay.expect(Locator.text("Judging has closed")).toHaveCount(1);
          yield* closedPlay.click(HtmlLocator.role("button", { name: "Reopen window" }));
          expect(reopenedBatches).toEqual([{ roundIds: ["closed_1"], closesAt: null }]);
        }),
      ).pipe(Effect.provide(testLayers)),
    );
  });
});
