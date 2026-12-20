import { describe, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";
import { RoundsEmptyStarter } from "./RoundsEmptyStarter.ts";

const HarnessMessage = UiSchema.TaggedEnum({
  SetMoreOpen: { open: Schema.Boolean },
  Batch: {},
  Custom: {},
  Participant: {},
});

const Harness = Html.component({
  name: "RoundsEmptyStarterHarness",
  props: Schema.Struct({
    topicCount: Schema.Number,
    jurorsCount: Schema.Number,
    canWrite: Schema.Boolean,
    batchCreating: Schema.Boolean,
  }),
  model: Schema.Struct({
    moreOpen: Schema.Boolean,
    lastAction: Schema.NullOr(Schema.String),
  }),
  message: HarnessMessage,
}).make({
  init: () => ({ moreOpen: false, lastAction: null }),
  update: {
    SetMoreOpen: ($, { open }) => $.evolve({ moreOpen: open }),
    Batch: ($) => $.evolve({ moreOpen: false, lastAction: "action:batch" }),
    Custom: ($) => $.evolve({ moreOpen: false, lastAction: "action:custom" }),
    Participant: ($) => $.evolve({ moreOpen: false, lastAction: "action:participant" }),
  },
  view: (h, model) =>
    h.div.children(
      RoundsEmptyStarter(h, {
        topicCount: h.props.topicCount,
        jurorsCount: h.props.jurorsCount,
        canWrite: h.props.canWrite,
        batchCreating: h.props.batchCreating,
        moreMenuOpen: model.moreOpen,
        onMoreMenuOpenChange: (open) => HarnessMessage.SetMoreOpen({ open }),
        onCreateTopicRounds: HarnessMessage.Batch(),
        onCreateCustomRound: HarnessMessage.Custom(),
        onStartParticipantVote: HarnessMessage.Participant(),
      }),
      model.lastAction ? h.output.children(model.lastAction) : null,
    ),
});

describe("RoundsEmptyStarter", () => {
  it("renders illustrative topic and class series examples and dispatches batch and menu actions", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(Harness, {
            topicCount: 5,
            jurorsCount: 0,
            canWrite: true,
            batchCreating: false,
          });

          yield* play.expect(Locator.text("01. Morning light")).toHaveCount(1);
          yield* play.expect(Locator.text("24h series")).toHaveCount(1);
          yield* play.expect(Locator.text("02. Quiet corner")).toHaveCount(1);
          yield* play.expect(Locator.text("12h series")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("button", { name: "Create 5 topic rounds" }));
          yield* play.expect(Locator.text("action:batch")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("button", { name: "More round options" }));
          yield* play.click(HtmlLocator.role("menuitem", { name: /Start participant vote/ }));
          yield* play.expect(Locator.text("action:participant")).toHaveCount(1);
        }),
      ).pipe(Effect.provide(TestHost.layer())),
    );
  });

  it("shows single New round CTA and reflects invited judges when fewer than two topics exist", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(Harness, {
            topicCount: 1,
            jurorsCount: 3,
            canWrite: true,
            batchCreating: false,
          });

          yield* play
            .expect(
              Locator.text(
                "Create a topic, class series, or full-event round. Photos shuffle blind and stay private until opened, ready for your 3 judges.",
              ),
            )
            .toHaveCount(1);

          yield* play.click(HtmlLocator.role("button", { name: "New round" }));
          yield* play.expect(Locator.text("action:custom")).toHaveCount(1);
        }),
      ).pipe(Effect.provide(TestHost.layer())),
    );
  });

  it("hides action buttons when the user cannot write", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(Harness, {
            topicCount: 2,
            jurorsCount: 0,
            canWrite: false,
            batchCreating: false,
          });

          yield* play.expect(HtmlLocator.role("button")).toHaveCount(0);
        }),
      ).pipe(Effect.provide(TestHost.layer())),
    );
  });
});
