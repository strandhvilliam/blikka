import { describe, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlScene from "effect/ui/html/testing/HtmlScene";
import * as Locator from "effect/ui/testing/Locator";
import * as UiSchema from "effect/ui/UiSchema";
import { SearchField } from "./SearchField.ts";

const SearchMessage = UiSchema.TaggedEnum({
  Changed: { value: Schema.String },
});

const SearchHarness = Html.component({
  name: "SearchHarness",
  props: Schema.Struct({}),
  model: Schema.Struct({ query: Schema.String }),
  message: SearchMessage,
}).make({
  init: () => ({ query: "" }),
  update: {
    Changed: ($, { value }) => $.evolve({ query: value }),
  },
  view: (h, model) =>
    SearchField(h, {
      label: "Search participants",
      value: model.query,
      onChange: (value) => SearchMessage.Changed({ value }),
      shortcut: "/",
    }),
});

describe("SearchField", () => {
  it("exposes a named searchbox and updates on typing", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const scene = yield* HtmlScene.make(SearchHarness, {});
          const input = HtmlLocator.role("searchbox", { name: "Search participants" });

          scene
            .expect(input)
            .toHaveValue("")
            .type(input, "Astrid")
            .expect(input)
            .toHaveValue("Astrid")
            .expect(Locator.text("/"))
            .toHaveCount(1);
        }),
      ),
    );
  });
});
