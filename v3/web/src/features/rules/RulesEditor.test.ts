import { describe, expect, it } from "bun:test";
import { mergeWithDefaultRules, RECOMMENDED_VALIDATION_RULES, type ValidationRule } from "@blikka/photos/validate";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import { type Competition, UpdateCompetition } from "@/api/competitions.ts";
import { PostToast } from "@/components/ui/toast.ts";
import { RulesEditor } from "./RulesEditor.ts";
import { cloneRules, groupRules, summarizeRules } from "./RulesEditor.logic.ts";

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
  contact_sheet_config: null,
  created_at: "2026-12-17T10:00:00Z",
  updated_at: "2026-12-17T10:00:00Z",
};

describe("RulesEditor.logic", () => {
  it("groups all 9 rules across the three categories and summarizes counts", () => {
    const groups = groupRules(RECOMMENDED_VALIDATION_RULES);

    expect(groups.map((group) => group.spec.id)).toEqual(["timing", "authenticity", "files"]);
    expect(groups.flatMap((group) => group.rules)).toHaveLength(9);
    expect(groups.map((group) => group.activeCount)).toEqual([2, 3, 2]);

    const summary = summarizeRules(RECOMMENDED_VALIDATION_RULES);

    expect(summary).toEqual({
      total: 9,
      enabled: 7,
      warning: 6,
      blocking: 1,
      hasActiveExifRules: true,
      missingExifEnabled: true,
    });
  });

  it("tracks blocking rules and missing EXIF coverage separately", () => {
    const rules = mergeWithDefaultRules([
      { rule: "within_timeframe", enabled: true, severity: "error", grace_minutes: 5 },
    ]);

    expect(summarizeRules(rules)).toEqual({
      total: 9,
      enabled: 1,
      warning: 0,
      blocking: 1,
      hasActiveExifRules: true,
      missingExifEnabled: false,
    });
  });
});

describe("RulesEditor", () => {
  it("applies recommended checks, supports reset, and saves validation_rules through UpdateCompetition", async () => {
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

    const TestToastLayer = PostToast.toLayer(Effect.succeed(() => Effect.void));

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(RulesEditor, {
            competition: baseCompetition,
            canWrite: true,
          });

          yield* play.expect(Locator.text("0 / 9")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("button", { name: "Use recommended" }));
          yield* play.expect(Locator.text("7 / 9")).toHaveCount(1);
          yield* play.expect(Locator.text("6 warn")).toHaveCount(1);
          yield* play.expect(Locator.text("1 block upload")).toHaveCount(1);
          yield* play.expect(Locator.text("Unsaved changes")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("button", { name: "Discard" }));
          yield* play.expect(Locator.text("0 / 9")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("button", { name: "Use recommended" }));
          yield* play.click(HtmlLocator.role("button", { name: "Save changes" }));
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer(), TestUpdateLayer, TestToastLayer))),
    );

    expect(savedRules).toBeDefined();
    expect(savedRules?.filter((rule) => rule.enabled).map((rule) => rule.rule)).toEqual([
      "within_timeframe",
      "chronological_order",
      "same_device",
      "editing_indicators",
      "no_duplicate_photos",
      "missing_exif",
      "allowed_formats",
    ]);
  });

  it("turns all rules off and surfaces missing EXIF hint when an EXIF rule is enabled alone", async () => {
    const TestUpdateLayer = UpdateCompetition.toLayer(
      Effect.succeed(({ body }) =>
        Effect.succeed({
          ...baseCompetition,
          validation_rules: body.validation_rules ?? [],
        }),
      ),
    );

    const TestToastLayer = PostToast.toLayer(Effect.succeed(() => Effect.void));

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(RulesEditor, {
            competition: {
              ...baseCompetition,
              validation_rules: cloneRules(RECOMMENDED_VALIDATION_RULES),
            },
            canWrite: true,
          });

          yield* play.expect(Locator.text("7 / 9")).toHaveCount(1);
          yield* play.click(HtmlLocator.role("button", { name: "Turn all off" }));
          yield* play.expect(Locator.text("0 / 9")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("switch", { name: "Capture time window" }));
          yield* play.expect(Locator.text("1 / 9")).toHaveCount(1);
          yield* play
            .expect(Locator.text("Recommended while EXIF checks are active so missing camera metadata is flagged."))
            .toHaveCount(1);
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer(), TestUpdateLayer, TestToastLayer))),
    );
  });
});
