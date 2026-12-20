import { describe, expect, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import {
  ClearOrganizationTerms,
  type OrganizationTerms,
  OrganizationTermsQuery,
  SaveOrganizationTerms,
} from "@/api/organizations.ts";
import { OrgTermsSection } from "./OrgTermsSection.ts";

const emptyTerms: OrganizationTerms = {
  active: null,
  versions: [],
  has_live_event: false,
};

describe("OrgTermsSection", () => {
  it("loads the starter template, previews markdown, saves v1 without flicker, and supports clearing", async () => {
    let savedPayload:
      | { readonly organizationId: string; readonly contentEn: string; readonly contentSv: string }
      | undefined;

    let clearedOrgId: string | undefined;
    let currentTerms: OrganizationTerms = emptyTerms;

    const layers = Layer.mergeAll(
      TestHost.layer(),
      OrganizationTermsQuery.toLayer(Effect.succeed(() => Effect.succeed(currentTerms))),
      SaveOrganizationTerms.toLayer(
        Effect.succeed((args) => {
          savedPayload = args;

          const created = {
            id: "tv_1",
            version: 1,
            content_en: args.contentEn,
            content_sv: args.contentSv,
            created_at: "2026-12-21T10:00:00Z",
            created_by_name: "Ada",
            accepted_count: 0,
          };

          currentTerms = {
            active: created,
            versions: [created],
            has_live_event: true,
          };

          return Effect.succeed(currentTerms);
        }),
      ),
      ClearOrganizationTerms.toLayer(
        Effect.succeed(({ organizationId }) => {
          clearedOrgId = organizationId;

          currentTerms = {
            ...currentTerms,
            active: null,
          };

          return Effect.succeed(currentTerms);
        }),
      ),
    );

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(OrgTermsSection, {
            organizationId: "org_1",
            organizationName: "Södermalms Fotoklubb",
            canWrite: true,
          });

          yield* play.expect(Locator.text("No organizer terms set yet")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("button", { name: "Start from template" }));
          yield* play.expect(Locator.text("Unsaved changes")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("radio", { name: "Preview" }));
          yield* play.expect(Locator.text("Competition terms and conditions")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("button", { name: "Save terms" }));
          yield* play.expect(Locator.text("Version 1 active")).toHaveCount(1);
          yield* play.expect(Locator.text("Saved as v1")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("button", { name: "Version history (1)" }));
          yield* play.expect(Locator.text("Terms version history")).toHaveCount(1);
          yield* play.click(HtmlLocator.role("button", { name: "Close" }));

          yield* play.click(HtmlLocator.role("button", { name: "Clear" }));
          yield* play.click(HtmlLocator.role("button", { name: "Clear active terms" }));
          yield* play.expect(Locator.text("No organizer terms set yet")).toHaveCount(1);
        }),
      ).pipe(Effect.provide(layers)),
    );

    expect(savedPayload?.organizationId).toBe("org_1");
    expect(savedPayload?.contentEn).toContain("Södermalms Fotoklubb");
    expect(savedPayload?.contentSv).toContain("Södermalms Fotoklubb");
    expect(clearedOrgId).toBe("org_1");
  });

  it("hides write controls for read-only members", async () => {
    const layers = Layer.mergeAll(
      TestHost.layer(),
      OrganizationTermsQuery.toLayer(
        Effect.succeed(() =>
          Effect.succeed({
            active: {
              id: "tv_1",
              version: 1,
              content_en: "# Club rules",
              content_sv: "",
              created_at: "2026-12-21T10:00:00Z",
              created_by_name: "Owner",
              accepted_count: 3,
            },
            versions: [
              {
                id: "tv_1",
                version: 1,
                content_en: "# Club rules",
                content_sv: "",
                created_at: "2026-12-21T10:00:00Z",
                created_by_name: "Owner",
                accepted_count: 3,
              },
            ],
            has_live_event: false,
          }),
        ),
      ),
      SaveOrganizationTerms.toLayer(Effect.succeed(() => Effect.die("unused"))),
      ClearOrganizationTerms.toLayer(Effect.succeed(() => Effect.die("unused"))),
    );

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(OrgTermsSection, {
            organizationId: "org_1",
            organizationName: "Photo Club",
            canWrite: false,
          });

          yield* play.expect(Locator.text("Version 1 active")).toHaveCount(1);
          yield* play.expect(Locator.text("Accepted by 3 participants")).toHaveCount(1);
          yield* play.expect(HtmlLocator.role("button", { name: "Clear" })).toHaveCount(0);
          yield* play.expect(HtmlLocator.role("button", { name: "Save as v2" })).toHaveCount(0);
        }),
      ).pipe(Effect.provide(layers)),
    );
  });
});
