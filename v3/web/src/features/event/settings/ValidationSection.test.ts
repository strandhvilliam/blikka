import { describe, expect, it } from "bun:test";
import type { ValidationRule } from "@blikka/photos/validate";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import { type Competition, UpdateCompetition } from "@/api/competitions.ts";
import { ValidationSection } from "./ValidationSection.ts";

const baseCompetition: Competition = {
  id: "comp_1",
  organization_id: "org_1",
  slug: "marathon",
  name: "Marathon",
  description: "",
  time_zone: "Europe/Stockholm",
  published_at: null,
  opens_at: null,
  closes_at: null,
  topics_in_sequence: false,
  minutes_per_topic: null,
  reference_prefix: null,
  reference_digits: null,
  reference_mode: "assigned",
  validation_rules: [],
  created_at: "2026-12-17T10:00:00Z",
  updated_at: "2026-12-17T10:00:00Z",
};

describe("ValidationSection", () => {
  it("applies recommended checks and saves validation_rules through UpdateCompetition", async () => {
    let savedRules: ReadonlyArray<ValidationRule> | undefined;

    const TestUpdateLayer = UpdateCompetition.toLayer(
      Effect.succeed(({ body }) => {
        savedRules = body.validation_rules;

        return Effect.succeed({
          ...baseCompetition,
          validation_rules: body.validation_rules ?? [],
        });
      }),
    );

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(ValidationSection, {
            competition: baseCompetition,
            canWrite: true,
          });

          yield* play.expect(Locator.text("No checks active.")).toHaveCount(1);
          yield* play.click(HtmlLocator.role("button", { name: "Use recommended" }));
          yield* play.expect(Locator.text("6 checks active.")).toHaveCount(1);
          yield* play.click(HtmlLocator.role("button", { name: "Save" }));
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer(), TestUpdateLayer))),
    );

    expect(savedRules).toBeDefined();
    expect(savedRules?.filter((rule) => rule.enabled).map((rule) => rule.rule)).toEqual([
      "within_timeframe",
      "chronological_order",
      "same_device",
      "editing_indicators",
      "no_duplicate_photos",
      "missing_exif",
    ]);
  });
});
