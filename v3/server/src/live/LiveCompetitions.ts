import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { MediaService } from "../media/service.ts";
import { SponsorRepo } from "../sponsors/SponsorRepo.ts";
import type { LiveCompetition, ReferenceState } from "./schemas.ts";

export class LiveCompetitions extends Context.Service<
  LiveCompetitions,
  {
    readonly getPublishedCompetition: (slug: string) => Effect.Effect<LiveCompetition, CompetitionNotFound>;
    readonly getReferenceState: (
      competitionId: string,
      reference: number,
    ) => Effect.Effect<ReferenceState, CompetitionNotFound>;
  }
>()("blikka/live/LiveCompetitions") {
  static readonly layer = Layer.effect(
    LiveCompetitions,
    Effect.gen(function* () {
      const database = yield* Db;
      const media = yield* MediaService;
      const { listLiveCompetitionSponsors } = yield* SponsorRepo;

      const getPublishedCompetition = Effect.fn("LiveCompetitions.getPublishedCompetition")(function* (slug: string) {
        const competition = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                id: model.competitions.id,
                slug: model.competitions.slug,
                name: model.competitions.name,
                description: model.competitions.description,
                organization_name: model.organizations.name,
                organization_avatar_key: model.organizations.avatarKey,
                terms_version: model.organizationTermsVersions.version,
                terms_content_en: model.organizationTermsVersions.contentEn,
                terms_content_sv: model.organizationTermsVersions.contentSv,
                terms_updated_at: model.organizationTermsVersions.createdAt,
                topic_count: sql<number>`(
                  select count(*)::int from ${model.topics}
                  where ${model.topics.competitionId} = ${model.competitions.id} and ${model.topics.deletedAt} is null
                )`,
                time_zone: model.competitions.timeZone,
                opens_at: model.competitions.opensAt,
                closes_at: model.competitions.closesAt,
                reference_prefix: model.competitions.referencePrefix,
                reference_digits: model.competitions.referenceDigits,
                reference_mode: model.competitions.referenceMode,
                validation_rules: model.competitions.validationRules,
              })
              .from(model.competitions)
              .innerJoin(model.organizations, eq(model.organizations.id, model.competitions.organizationId))
              .leftJoin(
                model.organizationTermsVersions,
                eq(model.organizationTermsVersions.id, model.organizations.activeTermsVersionId),
              )
              .where(
                and(
                  eq(model.competitions.slug, slug),
                  isNull(model.competitions.deletedAt),
                  isNotNull(model.competitions.publishedAt),
                ),
              ),
          () => new CompetitionNotFound(),
        );

        const concurrency = yield* database.concurrency;

        const [classes, divisions, sponsors, avatarUrl, socialAvatarUrl] = yield* Effect.all(
          [
            database.query((db) =>
              db
                .select({
                  id: model.classes.id,
                  name: model.classes.name,
                  description: model.classes.description,
                })
                .from(model.classes)
                .where(and(eq(model.classes.competitionId, competition.id), isNull(model.classes.deletedAt)))
                .orderBy(model.classes.firstPosition, model.classes.id),
            ),
            database.query((db) =>
              db
                .select({ id: model.divisions.id, name: model.divisions.name, icon: model.divisions.icon })
                .from(model.divisions)
                .where(and(eq(model.divisions.competitionId, competition.id), isNull(model.divisions.deletedAt)))
                .orderBy(model.divisions.id),
            ),
            listLiveCompetitionSponsors(competition.id),
            competition.organization_avatar_key
              ? media.publicUrl("avatar", competition.organization_avatar_key)
              : Effect.succeed(null),
            competition.organization_avatar_key
              ? media.publicUrl("avatar-png", competition.organization_avatar_key)
              : Effect.succeed(null),
          ],
          { concurrency },
        );

        const {
          organization_name,
          organization_avatar_key: _avatarKey,
          terms_version,
          terms_content_en,
          terms_content_sv,
          terms_updated_at,
          ...rest
        } = competition;

        const terms =
          terms_version !== null && terms_content_en !== null && terms_content_sv !== null && terms_updated_at !== null
            ? {
                version: terms_version,
                content_en: terms_content_en,
                content_sv: terms_content_sv,
                updated_at: terms_updated_at,
              }
            : null;

        return {
          ...rest,
          organization: {
            name: organization_name,
            avatar_url: avatarUrl,
            social_avatar_url: socialAvatarUrl,
          },
          classes,
          divisions,
          sponsors,
          terms,
        } satisfies LiveCompetition;
      });

      // Tells someone about to register for a typed event whether their number is free. Says nothing about who has it.
      const getReferenceState = Effect.fn("LiveCompetitions.getReferenceState")(function* (
        competitionId: string,
        reference: number,
      ) {
        yield* database.firstRowOrFail(
          (db) =>
            db
              .select({ id: model.competitions.id })
              .from(model.competitions)
              .where(
                and(
                  eq(model.competitions.id, competitionId),
                  isNull(model.competitions.deletedAt),
                  isNotNull(model.competitions.publishedAt),
                ),
              ),
          () => new CompetitionNotFound(),
        );

        const taken = yield* database.firstRow((db) =>
          db
            .select({ registeredAt: model.participants.registeredAt })
            .from(model.participants)
            .where(
              and(
                eq(model.participants.competitionId, competitionId),
                eq(model.participants.reference, reference),
                isNull(model.participants.deletedAt),
              ),
            ),
        );

        if (!taken) {
          return { state: "free" as const } satisfies ReferenceState;
        }

        return { state: taken.registeredAt ? ("registered" as const) : ("added" as const) } satisfies ReferenceState;
      });

      return LiveCompetitions.of({ getPublishedCompetition, getReferenceState });
    }),
  );
}
