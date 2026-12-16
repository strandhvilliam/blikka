import { describe, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";
import { ChoiceCards } from "./ChoiceCards.ts";

const OrderSchema = Schema.Literals(["all", "sequence"]);

const HarnessMessage = UiSchema.TaggedEnum({
  Picked: { value: OrderSchema },
});

const ChoiceCardsHarness = Html.component({
  name: "ChoiceCardsHarness",
  props: Schema.Struct({}),
  model: Schema.Struct({ value: OrderSchema }),
  message: HarnessMessage,
}).make({
  init: () => ({ value: "all" as const }),
  update: {
    Picked: ($, { value }) => $.evolve({ value }),
  },
  view: (h, model) =>
    h.div.children(
      h.h2.attr("id", "order-heading").children("Topic order"),
      ChoiceCards(h, {
        idPrefix: "order",
        labelledBy: "order-heading",
        value: model.value,
        onChange: (value) => HarnessMessage.Picked({ value }),
        options: [
          { value: "all", label: "All at once", description: "Every topic opens together." },
          { value: "sequence", label: "One after another", description: "Next unlocks when done." },
        ],
      }),
    ),
});

describe("ChoiceCards", () => {
  it("renders named radio choices and updates selection on click", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(ChoiceCardsHarness, {});
          const allRadio = HtmlLocator.role("radio", { name: "All at once" });
          const sequenceRadio = HtmlLocator.role("radio", { name: "One after another" });

          yield* play.expect(allRadio).toBeChecked(true);
          yield* play.expect(sequenceRadio).toBeChecked(false);
          yield* play.click(sequenceRadio);
          yield* play.expect(sequenceRadio).toBeChecked(true);
          yield* play.expect(allRadio).toBeChecked(false);
          yield* play.expect(Locator.text("Every topic opens together.")).toHaveCount(1);
        }),
      ).pipe(Effect.provide(TestHost.layer())),
    );
  });
});
