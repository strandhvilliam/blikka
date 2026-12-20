import { describe, expect, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import { type Organization, OrganizationQuery } from "@/api/organizations.ts";
import { DeleteSponsor, SaveSponsor, type Sponsor, SponsorLogoMutation, SponsorsQuery } from "@/api/sponsors.ts";
import { PostToast } from "@/components/ui/toast.ts";
import { LibraryPage } from "./LibraryPage.ts";

const makeOrg = (permissions: Array<Organization["permissions"][number]>): Organization => ({
  id: "org_1",
  slug: "photo-club",
  name: "Photo Club",
  avatar_url: null,
  role: "owner",
  permissions,
  created_at: "2026-05-01T10:00:00Z",
  updated_at: "2026-05-01T10:00:00Z",
});

const existingSponsor: Sponsor = {
  id: "sp_1",
  organization_id: "org_1",
  name: "Fujifilm Nordic",
  website_url: "https://fujifilm.com",
  logo_url: "https://media.test/fuji.svg",
  logo_content_type: "image/svg+xml",
  dark_logo_url: null,
  dark_logo_content_type: null,
  created_at: "2026-05-01T10:00:00Z",
  updated_at: "2026-05-01T10:00:00Z",
};

describe("LibraryPage", () => {
  it("shows logo slots immediately on new sponsor, validates URLs, and saves in one step", async () => {
    let savedArgs:
      | {
          readonly id: string | null;
          readonly organizationId: string;
          readonly name: string;
          readonly websiteUrl: string | null;
          readonly lightLogo: SponsorLogoMutation;
          readonly darkLogo: SponsorLogoMutation;
        }
      | undefined;

    const sponsorsList: Array<Sponsor> = [];

    const layers = Layer.mergeAll(
      TestHost.layer(),
      OrganizationQuery.toLayer(
        Effect.succeed(() => Effect.succeed(makeOrg(["organization:read", "organization:write"]))),
      ),
      SponsorsQuery.toLayer(Effect.succeed(() => Effect.succeed([...sponsorsList]))),
      SaveSponsor.toLayer(
        Effect.succeed((args) => {
          savedArgs = args;

          const created: Sponsor = {
            ...existingSponsor,
            id: "sp_new",
            name: args.name,
            website_url: args.websiteUrl,
            logo_url: null,
            logo_content_type: null,
          };

          sponsorsList.push(created);

          return Effect.succeed({ sponsor: created, logoError: null });
        }),
      ),
      DeleteSponsor.toLayer(Effect.succeed(() => Effect.die("unused"))),
      PostToast.toLayer(Effect.succeed(() => Effect.void)),
    );

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(LibraryPage, { organizationId: "org_1" });

          yield* play.expect(HtmlLocator.role("heading", { name: "Library", level: 1 })).toHaveCount(1);
          yield* play.expect(HtmlLocator.role("heading", { name: "Sponsors", level: 2 })).toHaveCount(1);
          yield* play.expect(Locator.text("No sponsors in your library yet")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("button", { name: "New sponsor" }));
          // Logo slots are available immediately without a separate step.
          yield* play.expect(Locator.text("Light surfaces")).toHaveCount(1);
          yield* play.expect(Locator.text("Dark surfaces")).toHaveCount(1);

          yield* play.type(Locator.attr("id", "sponsor-name"), "Kodak Alaris");
          yield* play.type(Locator.attr("id", "sponsor-website"), "javascript:alert(1)");
          yield* play.click(HtmlLocator.role("button", { name: "Add sponsor" }));

          yield* play.expect(Locator.text("Website URL must start with http:// or https://.")).toHaveCount(1);
          expect(savedArgs).toBeUndefined();

          yield* play.type(Locator.attr("id", "sponsor-website"), "kodak.com");
          yield* play.click(HtmlLocator.role("button", { name: "Add sponsor" }));

          // Dialog closes cleanly after the single-step save.
          yield* play.expect(HtmlLocator.role("dialog")).toHaveCount(0);
        }),
      ).pipe(Effect.provide(layers)),
    );

    expect(savedArgs).toEqual({
      id: null,
      organizationId: "org_1",
      name: "Kodak Alaris",
      websiteUrl: "https://kodak.com",
      lightLogo: SponsorLogoMutation.Keep(),
      darkLogo: SponsorLogoMutation.Keep(),
    });
  });

  it("deletes an existing sponsor after confirmation and hides actions for read-only members", async () => {
    let deletedId: string | undefined;

    const writeLayers = Layer.mergeAll(
      TestHost.layer(),
      OrganizationQuery.toLayer(
        Effect.succeed(() => Effect.succeed(makeOrg(["organization:read", "organization:write"]))),
      ),
      SponsorsQuery.toLayer(Effect.succeed(() => Effect.succeed([existingSponsor]))),
      SaveSponsor.toLayer(Effect.succeed(() => Effect.die("unused"))),
      DeleteSponsor.toLayer(
        Effect.succeed(({ id }) => {
          deletedId = id;

          return Effect.void;
        }),
      ),
      PostToast.toLayer(Effect.succeed(() => Effect.void)),
    );

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(LibraryPage, { organizationId: "org_1" });

          yield* play.expect(Locator.text("Fujifilm Nordic")).toHaveCount(1);
          yield* play.click(HtmlLocator.role("button", { name: "Delete Fujifilm Nordic" }));
          yield* play.click(HtmlLocator.role("button", { name: "Delete sponsor" }));
        }),
      ).pipe(Effect.provide(writeLayers)),
    );

    expect(deletedId).toBe("sp_1");

    const readOnlyLayers = Layer.mergeAll(
      TestHost.layer(),
      OrganizationQuery.toLayer(Effect.succeed(() => Effect.succeed(makeOrg(["organization:read"])))),
      SponsorsQuery.toLayer(Effect.succeed(() => Effect.succeed([existingSponsor]))),
      SaveSponsor.toLayer(Effect.succeed(() => Effect.die("unused"))),
      DeleteSponsor.toLayer(Effect.succeed(() => Effect.die("unused"))),
      PostToast.toLayer(Effect.succeed(() => Effect.void)),
    );

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(LibraryPage, { organizationId: "org_1" });

          yield* play.expect(Locator.text("Fujifilm Nordic")).toHaveCount(1);
          yield* play.expect(HtmlLocator.role("button", { name: "New sponsor" })).toHaveCount(0);
          yield* play.expect(HtmlLocator.role("button", { name: "Edit" })).toHaveCount(0);
        }),
      ).pipe(Effect.provide(readOnlyLayers)),
    );
  });
});
