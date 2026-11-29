import { and, count, eq, inArray, isNotNull, isNull, sql, type SQLWrapper } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { dbQuery, dbQueryUnique, firstRow, firstRowOrFail, paginate, withDb, withTransaction } from "../kit/db.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import { recordProgress } from "../participants/progress.ts";
import type { OrganizationNotFound } from "../organizations/schemas.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { lockCompetition } from "./repository.ts";
import {
  type Competition,
  type CompetitionCreate,
  CompetitionHasNoTopics,
  CompetitionHasParticipants,
  CompetitionNameTaken,
  CompetitionNotFound,
  CompetitionOpen,
  type CompetitionUpdate,
  CompetitionWindowInvalid,
  slugOf,
  TimeLimitNeedsSequence,
} from "./schemas.ts";

const columns = {
  id: model.competitions.id,
  organization_id: model.competitions.organizationId,
  slug: model.competitions.slug,
  name: model.competitions.name,
  description: model.competitions.description,
  time_zone: model.competitions.timeZone,
  published_at: model.competitions.publishedAt,
  opens_at: model.competitions.opensAt,
  closes_at: model.competitions.closesAt,
  topics_in_sequence: model.competitions.topicsInSequence,
  minutes_per_topic: model.competitions.minutesPerTopic,
  reference_prefix: model.competitions.referencePrefix,
  reference_digits: model.competitions.referenceDigits,
  reference_mode: model.competitions.referenceMode,
  created_at: model.competitions.createdAt,
  updated_at: model.competitions.updatedAt,
};

export class CompetitionsService extends Context.Service<
  CompetitionsService,
  {
    readonly list: (
      caller: User,
      query?: { readonly organization_id?: string } & PageParams,
    ) => Effect.Effect<Paginated<Competition>>;
    readonly get: (caller: User, id: string) => Effect.Effect<Competition, CompetitionNotFound>;
    readonly create: (
      caller: User,
      input: CompetitionCreate,
    ) => Effect.Effect<Competition, OrganizationNotFound | PermissionDenied | CompetitionNameTaken>;
    readonly update: (
      caller: User,
      id: string,
      patch: CompetitionUpdate,
    ) => Effect.Effect<
      Competition,
      | PermissionDenied
      | CompetitionNotFound
      | CompetitionNameTaken
      | CompetitionOpen
      | CompetitionWindowInvalid
      | TimeLimitNeedsSequence
    >;
    readonly publish: (
      caller: User,
      id: string,
    ) => Effect.Effect<Competition, PermissionDenied | CompetitionNotFound | CompetitionHasNoTopics>;
    readonly unpublish: (
      caller: User,
      id: string,
    ) => Effect.Effect<Competition, PermissionDenied | CompetitionNotFound | CompetitionHasParticipants>;
    readonly remove: (caller: User, id: string) => Effect.Effect<void, PermissionDenied | CompetitionNotFound>;
    readonly writable: (caller: User, id: string) => Effect.Effect<Competition, PermissionDenied | CompetitionNotFound>;
    readonly selectReadableIds: (caller: User) => SQLWrapper;
  }
>()("blikka/competitions/CompetitionsService") {
  static readonly layer = Layer.effect(
    CompetitionsService,
    Effect.gen(function* () {
      const db = yield* Db;
      const { authorize, selectAccessibleCompetitionIds, selectAccessibleOrganizationIds } = yield* PermissionsService;

      const readable = (caller: User) =>
        and(
          inArray(model.competitions.organizationId, selectAccessibleOrganizationIds(caller, "competitions:read")),
          isNull(model.competitions.deletedAt),
        );

      const selectReadableIds = (caller: User) => selectAccessibleCompetitionIds(caller, "competitions:read");

      const list = Effect.fn("CompetitionsService.list")(function* (
        caller: User,
        query?: { readonly organization_id?: string } & PageParams,
      ) {
        const filters = [readable(caller)];

        if (query?.organization_id) {
          filters.push(eq(model.competitions.organizationId, query.organization_id));
        }

        const where = and(...filters);

        return yield* withDb(
          db,
          paginate(query, {
            count: (d) => d.select({ count: count() }).from(model.competitions).where(where),
            items: (d, { limit, offset }) =>
              d
                .select(columns)
                .from(model.competitions)
                .where(where)
                .orderBy(model.competitions.id)
                .limit(limit)
                .offset(offset),
          }),
        );
      });

      const get = Effect.fn("CompetitionsService.get")(function* (caller: User, id: string) {
        return yield* withDb(
          db,
          firstRowOrFail(
            (d) =>
              d
                .select(columns)
                .from(model.competitions)
                .where(and(readable(caller), eq(model.competitions.id, id))),
            () => new CompetitionNotFound(),
          ),
        );
      });

      const create = Effect.fn("CompetitionsService.create")(function* (caller: User, input: CompetitionCreate) {
        yield* authorize(caller, "competitions:write", input.organization_id);

        return yield* withDb(
          db,
          firstRowOrFail(
            (d) =>
              d
                .insert(model.competitions)
                .values({
                  organizationId: input.organization_id,
                  name: input.name,
                  slug: slugOf(input.name),
                  timeZone: input.time_zone,
                })
                .onConflictDoNothing({
                  target: model.competitions.slug,
                  where: isNull(model.competitions.deletedAt),
                })
                .returning(columns),
            () => new CompetitionNameTaken(),
          ),
        );
      });

      const writable = Effect.fn("CompetitionsService.writable")(function* (caller: User, id: string) {
        const competition = yield* get(caller, id);
        yield* authorize(caller, "competitions:write", competition.organization_id).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new CompetitionNotFound())),
        );

        return competition;
      });

      const update = Effect.fn("CompetitionsService.update")(function* (
        caller: User,
        id: string,
        patch: CompetitionUpdate,
      ) {
        const current = yield* writable(caller, id);

        // Participants who registered got their numbers one way, so the way stays once submissions open.
        if (
          patch.reference_mode !== undefined &&
          patch.reference_mode !== current.reference_mode &&
          current.opens_at &&
          current.opens_at <= new Date()
        ) {
          return yield* new CompetitionOpen();
        }

        const opensAt = patch.opens_at === undefined ? current.opens_at : patch.opens_at;
        const closesAt = patch.closes_at === undefined ? current.closes_at : patch.closes_at;

        if (opensAt && closesAt && closesAt <= opensAt) {
          return yield* new CompetitionWindowInvalid();
        }

        const inSequence = patch.topics_in_sequence ?? current.topics_in_sequence;

        const minutesPerTopic =
          patch.minutes_per_topic === undefined ? current.minutes_per_topic : patch.minutes_per_topic;

        if (minutesPerTopic !== null && !inSequence) {
          return yield* new TimeLimitNeedsSequence();
        }

        return yield* withTransaction(
          db,
          Effect.gen(function* () {
            const locked = yield* lockCompetition(id);

            if (!locked) {
              return yield* new CompetitionNotFound();
            }

            const renamedSlug = patch.name === undefined ? undefined : slugOf(patch.name);

            const slug =
              renamedSlug && locked.publishedAt === null && renamedSlug !== locked.slug ? renamedSlug : undefined;

            const [competition] = yield* dbQueryUnique(
              (d) =>
                d
                  .update(model.competitions)
                  .set({
                    name: patch.name,
                    slug,
                    description: patch.description,
                    timeZone: patch.time_zone,
                    opensAt: patch.opens_at,
                    closesAt: patch.closes_at,
                    topicsInSequence: patch.topics_in_sequence,
                    minutesPerTopic: patch.minutes_per_topic,
                    referencePrefix: patch.reference_prefix,
                    referenceDigits: patch.reference_digits,
                    referenceMode: patch.reference_mode,
                  })
                  .where(and(eq(model.competitions.id, id), isNull(model.competitions.deletedAt)))
                  .returning(columns),
              { competitions_slug_unique: () => new CompetitionNameTaken() },
            );

            if (!competition) {
              return yield* new CompetitionNotFound();
            }

            if (
              patch.opens_at !== undefined ||
              patch.closes_at !== undefined ||
              patch.topics_in_sequence !== undefined ||
              patch.minutes_per_topic !== undefined
            ) {
              yield* recordProgress(id);
            }

            return competition;
          }),
        );
      });

      const publish = Effect.fn("CompetitionsService.publish")(function* (caller: User, id: string) {
        yield* writable(caller, id);

        return yield* withTransaction(
          db,
          Effect.gen(function* () {
            const locked = yield* lockCompetition(id);

            if (!locked) {
              return yield* new CompetitionNotFound();
            }

            const topic = yield* firstRow((d) =>
              d
                .select({ id: model.topics.id })
                .from(model.topics)
                .where(and(eq(model.topics.competitionId, id), isNull(model.topics.deletedAt)))
                .limit(1),
            );

            if (!topic) {
              return yield* new CompetitionHasNoTopics();
            }

            return yield* firstRowOrFail(
              (d) =>
                d
                  .update(model.competitions)
                  .set({ publishedAt: sql`coalesce(${model.competitions.publishedAt}, now())` })
                  .where(and(eq(model.competitions.id, id), isNull(model.competitions.deletedAt)))
                  .returning(columns),
              () => new CompetitionNotFound(),
            );
          }),
        );
      });

      const unpublish = Effect.fn("CompetitionsService.unpublish")(function* (caller: User, id: string) {
        yield* writable(caller, id);

        return yield* withTransaction(
          db,
          Effect.gen(function* () {
            const locked = yield* lockCompetition(id);

            if (!locked) {
              return yield* new CompetitionNotFound();
            }

            const participant = yield* firstRow((d) =>
              d
                .select({ id: model.participants.id })
                .from(model.participants)
                .where(
                  and(
                    eq(model.participants.competitionId, id),
                    isNull(model.participants.deletedAt),
                    // People added in advance haven't seen the event yet, so it can still go back to a draft.
                    isNotNull(model.participants.registeredAt),
                  ),
                )
                .limit(1),
            );

            if (participant) {
              return yield* new CompetitionHasParticipants();
            }

            return yield* firstRowOrFail(
              (d) =>
                d
                  .update(model.competitions)
                  .set({ publishedAt: null })
                  .where(and(eq(model.competitions.id, id), isNull(model.competitions.deletedAt)))
                  .returning(columns),
              () => new CompetitionNotFound(),
            );
          }),
        );
      });

      const remove = Effect.fn("CompetitionsService.remove")(function* (caller: User, id: string) {
        yield* writable(caller, id);
        yield* withDb(
          db,
          dbQuery((d) =>
            d
              .update(model.competitions)
              .set({ deletedAt: sql`now()` })
              .where(and(eq(model.competitions.id, id), isNull(model.competitions.deletedAt))),
          ),
        );
      });

      return CompetitionsService.of({
        list,
        get,
        create,
        update,
        publish,
        unpublish,
        remove,
        writable,
        selectReadableIds,
      });
    }),
  );
}
