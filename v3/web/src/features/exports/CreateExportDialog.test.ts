import { describe, expect, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import type { Class } from "@/api/classes.ts";
import type { Competition } from "@/api/competitions.ts";
import { CreateExport, type ExportLayout, type ExportScope } from "@/api/exports.ts";
import type { Topic } from "@/api/topics.ts";
import { CopyText, PostToast } from "@/components/ui/toast.ts";
import { CreateExportDialog } from "./CreateExportDialog.ts";

const sampleCompetition: Competition = {
  id: "comp_1",
  organization_id: "org_1",
  slug: "contact-sheet-test",
  name: "Contact Sheet Test",
  description: "",
  time_zone: "Europe/Stockholm",
  published_at: "2026-12-16T10:00:00Z",
  opens_at: null,
  closes_at: null,
  topics_in_sequence: false,
  minutes_per_topic: null,
  reference_prefix: null,
  reference_digits: 4,
  reference_mode: "assigned",
  validation_rules: [],
  contact_sheet_config: null,
  created_at: "2026-12-16T09:00:00Z",
  updated_at: "2026-12-16T09:00:00Z",
};

const sampleClass: Class = {
  id: "cls_1",
  competition_id: "comp_1",
  name: "24h",
  description: "",
  first_position: 1,
  topic_count: 24,
  participants: 12,
  created_at: "2026-12-16T09:00:00Z",
  updated_at: "2026-12-16T09:00:00Z",
};

const sampleTopic: Topic = {
  id: "top_1",
  competition_id: "comp_1",
  sponsor_id: null,
  name: "Morning Light",
  position: 1,
  opens_at: null,
  closes_at: null,
  submissions: 9,
  created_at: "2026-12-16T09:00:00Z",
  updated_at: "2026-12-16T09:00:00Z",
};

describe("CreateExportDialog", () => {
  it("updates the folder preview live, creates an export, and reveals the one-time CLI command", async () => {
    let submitted:
      | {
          readonly scope: ExportScope;
          readonly scopeId: string | null;
          readonly layout: ExportLayout;
          readonly anonymize: boolean;
          readonly includeContactSheets: boolean;
          readonly includeMetadataCsv: boolean;
        }
      | undefined;

    let copiedText: string | undefined;

    const TestCreateExport = CreateExport.toLayer(
      Effect.succeed((input) => {
        submitted = {
          scope: input.scope,
          scopeId: input.scopeId,
          layout: input.layout,
          anonymize: input.anonymize,
          includeContactSheets: input.includeContactSheets,
          includeMetadataCsv: input.includeMetadataCsv,
        };

        return Effect.succeed({
          token: "blk_exp_live_token",
          export: {
            id: "exp_1",
            competition_id: input.competitionId,
            created_by: "user_1",
            scope: input.scope,
            scope_id: input.scopeId,
            layout: input.layout,
            anonymize: input.anonymize,
            include_contact_sheets: input.includeContactSheets,
            include_metadata_csv: input.includeMetadataCsv,
            total_files: 9,
            total_bytes: 78_538_342,
            page_count: 1,
            page_size: 200,
            expires_at: "2026-12-27T16:33:00.000Z",
            revoked_at: null,
            last_accessed_at: null,
            created_at: "2026-12-20T16:33:00.000Z",
            updated_at: "2026-12-20T16:33:00.000Z",
          },
        });
      }),
    );

    const TestPostToast = PostToast.toLayer(Effect.succeed(() => Effect.void));

    const TestCopyText = CopyText.toLayer(
      Effect.succeed(({ text }) => {
        copiedText = text;

        return Effect.succeed(true);
      }),
    );

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(CreateExportDialog, {
            open: true,
            competition: sampleCompetition,
            classes: [sampleClass],
            topics: [sampleTopic],
            rounds: [],
          });

          yield* play.expect(Locator.text("└── 24h/")).toHaveCount(1);
          yield* play.expect(Locator.text("    └── 0001/")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("radio", { name: "By topic" }));
          yield* play.expect(Locator.text("└── 01/")).toHaveCount(1);
          yield* play.expect(Locator.text("    └── 24h/")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("button", { name: "Create export" }));

          yield* play.expect(Locator.text("Export ready")).toHaveCount(1);
          yield* play.expect(Locator.text("npx @blikka/cli export pull blk_exp_live_token")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("button", { name: "Copy command" }));
          yield* play.expect(HtmlLocator.role("button", { name: "Copied" })).toHaveCount(1);
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer(), TestCreateExport, TestPostToast, TestCopyText))),
    );

    expect(submitted).toEqual({
      scope: "all",
      scopeId: null,
      layout: "by_topic",
      anonymize: false,
      includeContactSheets: false,
      includeMetadataCsv: true,
    });
    expect(copiedText).toBe("npx @blikka/cli export pull blk_exp_live_token");
  });

  it("sends anonymize: false when submissions.csv is unchecked", async () => {
    let submittedAnonymize: boolean | undefined;
    let submittedCsv: boolean | undefined;

    const TestCreateExport = CreateExport.toLayer(
      Effect.succeed((input) => {
        submittedAnonymize = input.anonymize;
        submittedCsv = input.includeMetadataCsv;

        return Effect.succeed({
          token: "blk_exp_no_csv",
          export: {
            id: "exp_2",
            competition_id: input.competitionId,
            created_by: "user_1",
            scope: input.scope,
            scope_id: input.scopeId,
            layout: input.layout,
            anonymize: input.anonymize,
            include_contact_sheets: input.includeContactSheets,
            include_metadata_csv: input.includeMetadataCsv,
            total_files: 4,
            total_bytes: 12_000_000,
            page_count: 1,
            page_size: 200,
            expires_at: "2026-12-27T16:33:00.000Z",
            revoked_at: null,
            last_accessed_at: null,
            created_at: "2026-12-20T16:33:00.000Z",
            updated_at: "2026-12-20T16:33:00.000Z",
          },
        });
      }),
    );

    const TestPostToast = PostToast.toLayer(Effect.succeed(() => Effect.void));
    const TestCopyText = CopyText.toLayer(Effect.succeed(() => Effect.succeed(true)));

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(CreateExportDialog, {
            open: true,
            competition: sampleCompetition,
            classes: [sampleClass],
            topics: [sampleTopic],
            rounds: [],
          });

          yield* play.click(HtmlLocator.role("checkbox", { name: "Omit participant names and emails" }));
          yield* play.expect(Locator.text("names & emails omitted")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("checkbox", { name: "Include submissions.csv" }));
          yield* play.expect(Locator.text("├── submissions.csv")).toHaveCount(0);

          yield* play.click(HtmlLocator.role("button", { name: "Create export" }));
          yield* play.expect(Locator.text("Export ready")).toHaveCount(1);
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer(), TestCreateExport, TestPostToast, TestCopyText))),
    );

    expect(submittedCsv).toBe(false);
    expect(submittedAnonymize).toBe(false);
  });
});
