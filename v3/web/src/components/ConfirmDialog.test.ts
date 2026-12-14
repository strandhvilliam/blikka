import { describe, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";
import { ConfirmDialogView } from "./ConfirmDialog.ts";

const DialogMessage = UiSchema.TaggedEnum({
  SetOpen: { open: Schema.Boolean },
  Confirmed: {},
});

const ConfirmHarness = Html.component({
  name: "ConfirmHarness",
  props: Schema.Struct({
    failMessage: Schema.NullOr(Schema.String),
  }),
  model: Schema.Struct({
    open: Schema.Boolean,
    confirmed: Schema.Number,
    error: Schema.NullOr(Schema.String),
  }),
  message: DialogMessage,
}).make({
  init: () => ({ open: true, confirmed: 0, error: null }),
  update: {
    SetOpen: ($, { open }) => $.evolve({ open }),
    Confirmed: ($) =>
      $.props.failMessage !== null
        ? $.evolve({ error: $.props.failMessage })
        : $.evolve({ confirmed: $.model.confirmed + 1, open: false, error: null }),
  },
  view: (h, model) =>
    h.div.children(
      h.span.attr("data-count", "").children(`Confirmed: ${model.confirmed}`),
      ConfirmDialogView(h, {
        key: "confirm-test",
        open: model.open,
        title: "Delete topic?",
        description: "Removes the topic and its photos.",
        action: "Delete forever",
        error: model.error,
        onOpenChange: (open) => DialogMessage.SetOpen({ open }),
        onConfirm: DialogMessage.Confirmed(),
      }),
    ),
});

describe("ConfirmDialogView", () => {
  it("runs confirm action and closes when confirmed", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(ConfirmHarness, { failMessage: null });

          yield* play.expect(HtmlLocator.role("alertdialog")).toHaveCount(1);
          yield* play.click(HtmlLocator.role("button", { name: "Delete forever" }));

          yield* play.expect(Locator.text("Confirmed: 1")).toHaveCount(1);
        }),
      ).pipe(Effect.provide(TestHost.layer())),
    );
  });

  it("displays an error alert when confirm fails", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(ConfirmHarness, {
            failMessage: "Move participants out of this class first.",
          });

          yield* play.click(HtmlLocator.role("button", { name: "Delete forever" }));
          yield* play.expect(HtmlLocator.role("alert")).toHaveText("Move participants out of this class first.");
        }),
      ).pipe(Effect.provide(TestHost.layer())),
    );
  });
});
