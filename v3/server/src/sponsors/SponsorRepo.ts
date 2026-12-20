import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { ContactSheetSponsor } from "../contactSheets/schemas.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import type { LiveSponsor, LiveTopicSponsor } from "../live/schemas.ts";
import { MediaService } from "../media/service.ts";

const { competitionSponsors, sponsors } = model;

export type SponsorLogoUrls = {
  readonly logo_url: string | null;
  readonly dark_logo_url: string | null;
};

export type ContactSheetSponsorRow = {
  readonly id: string;
  readonly sponsorId: string;
  readonly name: string;
  readonly logoKey: string | null;
  readonly logoContentType: string | null;
  readonly logoEtag: string | null;
  readonly darkLogoKey: string | null;
  readonly darkLogoContentType: string | null;
  readonly darkLogoEtag: string | null;
};

export type ContactSheetSponsorsBundle = {
  readonly rows: ReadonlyArray<ContactSheetSponsorRow>;
  readonly sponsorFingerprint: string;
};

export class SponsorRepo extends Context.Service<
  SponsorRepo,
  {
    readonly resolveLogos: (keys: {
      readonly logoKey: string | null;
      readonly darkLogoKey: string | null;
    }) => Effect.Effect<SponsorLogoUrls>;
    readonly existsInOrganization: (sponsorId: string, organizationId: string) => Effect.Effect<boolean>;
    readonly listLiveCompetitionSponsors: (competitionId: string) => Effect.Effect<Array<LiveSponsor>>;
    readonly loadLiveTopicSponsors: (
      sponsorIds: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyMap<string, LiveTopicSponsor>>;
    readonly loadContactSheetSponsors: (competitionId: string) => Effect.Effect<ContactSheetSponsorsBundle>;
    readonly signContactSheetSponsors: (
      rows: ReadonlyArray<ContactSheetSponsorRow>,
    ) => Effect.Effect<Array<ContactSheetSponsor>>;
  }
>()("blikka/sponsors/SponsorRepo") {
  static readonly layer = Layer.effect(
    SponsorRepo,
    Effect.gen(function* () {
      const database = yield* Db;
      const media = yield* MediaService;

      const resolveLogos = Effect.fn("SponsorRepo.resolveLogos")(function* (keys: {
        readonly logoKey: string | null;
        readonly darkLogoKey: string | null;
      }) {
        const [logoUrl, darkLogoUrl] = yield* Effect.all(
          [
            keys.logoKey ? media.publicUrl("sponsor", keys.logoKey) : Effect.succeed(null),
            keys.darkLogoKey ? media.publicUrl("sponsor", keys.darkLogoKey) : Effect.succeed(null),
          ],
          { concurrency: 2 },
        );

        return { logo_url: logoUrl, dark_logo_url: darkLogoUrl } satisfies SponsorLogoUrls;
      });

      const existsInOrganization = Effect.fn("SponsorRepo.existsInOrganization")(function* (
        sponsorId: string,
        organizationId: string,
      ) {
        const row = yield* database.firstRow((db) =>
          db
            .select({ id: sponsors.id })
            .from(sponsors)
            .where(
              and(eq(sponsors.id, sponsorId), eq(sponsors.organizationId, organizationId), isNull(sponsors.deletedAt)),
            ),
        );

        return row !== undefined;
      });

      const listLiveCompetitionSponsors = Effect.fn("SponsorRepo.listLiveCompetitionSponsors")(function* (
        competitionId: string,
      ) {
        const rows = yield* database.query((db) =>
          db
            .select({
              id: sponsors.id,
              name: sponsors.name,
              websiteUrl: sponsors.websiteUrl,
              logoKey: sponsors.logoKey,
              darkLogoKey: sponsors.darkLogoKey,
              label: competitionSponsors.label,
              featured: competitionSponsors.featured,
              showOnWelcome: competitionSponsors.showOnWelcome,
              showOnFinished: competitionSponsors.showOnFinished,
              showOnPortal: competitionSponsors.showOnPortal,
            })
            .from(competitionSponsors)
            .innerJoin(sponsors, eq(sponsors.id, competitionSponsors.sponsorId))
            .where(and(eq(competitionSponsors.competitionId, competitionId), isNull(sponsors.deletedAt)))
            .orderBy(asc(competitionSponsors.position)),
        );

        return yield* Effect.forEach(
          rows,
          (row) =>
            Effect.gen(function* () {
              const logos = yield* resolveLogos({ logoKey: row.logoKey, darkLogoKey: row.darkLogoKey });

              return {
                id: row.id,
                name: row.name,
                website_url: row.websiteUrl,
                ...logos,
                label: row.label,
                featured: row.featured,
                show_on_welcome: row.showOnWelcome,
                show_on_finished: row.showOnFinished,
                show_on_portal: row.showOnPortal,
              } satisfies LiveSponsor;
            }),
          { concurrency: 8 },
        );
      });

      const loadLiveTopicSponsors = Effect.fn("SponsorRepo.loadLiveTopicSponsors")(function* (
        sponsorIds: ReadonlyArray<string>,
      ) {
        if (sponsorIds.length === 0) {
          return new Map<string, LiveTopicSponsor>();
        }

        const rows = yield* database.query((db) =>
          db
            .select({
              id: sponsors.id,
              name: sponsors.name,
              websiteUrl: sponsors.websiteUrl,
              logoKey: sponsors.logoKey,
              darkLogoKey: sponsors.darkLogoKey,
            })
            .from(sponsors)
            .where(and(inArray(sponsors.id, [...sponsorIds]), isNull(sponsors.deletedAt))),
        );

        const hydrated = yield* Effect.forEach(
          rows,
          (row) =>
            Effect.gen(function* () {
              const logos = yield* resolveLogos({ logoKey: row.logoKey, darkLogoKey: row.darkLogoKey });

              return {
                id: row.id,
                name: row.name,
                website_url: row.websiteUrl,
                ...logos,
              } satisfies LiveTopicSponsor;
            }),
          { concurrency: 8 },
        );

        return new Map(hydrated.map((sponsor) => [sponsor.id, sponsor]));
      });

      const loadContactSheetSponsors = Effect.fn("SponsorRepo.loadContactSheetSponsors")(function* (
        competitionId: string,
      ) {
        const rows = yield* database.query((db) =>
          db
            .select({
              id: competitionSponsors.id,
              sponsorId: sponsors.id,
              name: sponsors.name,
              logoKey: sponsors.logoKey,
              logoContentType: sponsors.logoContentType,
              logoEtag: sponsors.logoEtag,
              darkLogoKey: sponsors.darkLogoKey,
              darkLogoContentType: sponsors.darkLogoContentType,
              darkLogoEtag: sponsors.darkLogoEtag,
            })
            .from(competitionSponsors)
            .innerJoin(sponsors, eq(sponsors.id, competitionSponsors.sponsorId))
            .where(
              and(
                eq(competitionSponsors.competitionId, competitionId),
                eq(competitionSponsors.showOnContactSheet, true),
                isNull(sponsors.deletedAt),
              ),
            )
            .orderBy(asc(competitionSponsors.position)),
        );

        const withLogos = rows.filter((row) => row.logoKey !== null || row.darkLogoKey !== null);

        const sponsorFingerprint = withLogos
          .map((row) => `${row.sponsorId}:${row.logoEtag ?? ""}:${row.darkLogoEtag ?? ""}`)
          .join("|");

        return { rows: withLogos, sponsorFingerprint } satisfies ContactSheetSponsorsBundle;
      });

      const signContactSheetSponsors = Effect.fn("SponsorRepo.signContactSheetSponsors")(function* (
        rows: ReadonlyArray<ContactSheetSponsorRow>,
      ) {
        return yield* Effect.forEach(
          rows,
          (row) =>
            Effect.gen(function* () {
              const logos = yield* resolveLogos({ logoKey: row.logoKey, darkLogoKey: row.darkLogoKey });

              return {
                id: row.id,
                sponsor_id: row.sponsorId,
                name: row.name,
                ...logos,
              } satisfies ContactSheetSponsor;
            }),
          { concurrency: 8 },
        );
      });

      return SponsorRepo.of({
        resolveLogos,
        existsInOrganization,
        listLiveCompetitionSponsors,
        loadLiveTopicSponsors,
        loadContactSheetSponsors,
        signContactSheetSponsors,
      });
    }),
  );
}
