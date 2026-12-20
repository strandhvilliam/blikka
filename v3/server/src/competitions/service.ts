import { resolveContactSheetConfig } from "@blikka/photos/contactSheet";
import { and, count, eq, inArray, isNotNull, isNull, sql, type SQLWrapper } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import { ProgressService } from "../participants/ProgressService.ts";
import { ValidationsService } from "../validations/service.ts";
import type { OrganizationNotFound } from "../organizations/schemas.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { CompetitionRepo } from "./CompetitionRepo.ts";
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
  validation_rules: model.competitions.validationRules,
  contact_sheet_config: model.competitions.contactSheetConfig,
  created_at: model.competitions.createdAt,
  updated_at: model.competitions.updatedAt,
};

const normalizeCompetition = (row: Competition): Competition =>
  row.contact_sheet_config === null
    ? row
    : { ...row, contact_sheet_config: resolveContactSheetConfig(row.contact_sheet_config) };

export class CompetitionsService extends Context.Service<
  CompetitionsService,
  {
    readonly list: (
      caller: User,
      query?: { readonly organization_id?: string } & PageParams,
    ) => Effect.Effect<Paginated<Competition>>;
    readonly get: (caller: User, id: string) => Effect.Effect<Competition, CompetitionNotFound>;
    readonly getBySlug: (caller: User, slug: string) => Effect.Effect<Competition, CompetitionNotFound>;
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
      const database = yield* Db;
      const { lockCompetition } = yield* CompetitionRepo;
      const { recordProgress } = yield* ProgressService;
      const { revalidateCompetition } = yield* ValidationsService;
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

        const page = yield* database.paginate(query, {
          count: (db) => db.select({ count: count() }).from(model.competitions).where(where),
          items: (db, { limit, offset }) =>
            db
              .select(columns)
              .from(model.competitions)
              .where(where)
              .orderBy(model.competitions.id)
              .limit(limit)
              .offset(offset),
        });

        return { ...page, items: page.items.map(normalizeCompetition) };
      });

      const get = Effect.fn("CompetitionsService.get")(function* (caller: User, id: string) {
        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select(columns)
              .from(model.competitions)
              .where(and(readable(caller), eq(model.competitions.id, id))),
          () => new CompetitionNotFound(),
        );

        return normalizeCompetition(row);
      });

      const getBySlug = Effect.fn("CompetitionsService.getBySlug")(function* (caller: User, slug: string) {
        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select(columns)
              .from(model.competitions)
              .where(and(readable(caller), eq(model.competitions.slug, slug))),
          () => new CompetitionNotFound(),
        );

        return normalizeCompetition(row);
      });

      const create = Effect.fn("CompetitionsService.create")(function* (caller: User, input: CompetitionCreate) {
        yield* authorize(caller, "competitions:write", input.organization_id);

        return yield* database.firstRowOrFail(
          (db) =>
            db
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
        yield* writable(caller, id);

        return yield* database.transaction(
          Effect.gen(function* () {
            const locked = yield* lockCompetition(id);

            if (!locked) {
              return yield* new CompetitionNotFound();
            }

            // Participants who registered got their numbers one way, so the way stays once submissions open.
            if (patch.reference_mode !== undefined && patch.reference_mode !== locked.referenceMode && locked.opened) {
              return yield* new CompetitionOpen();
            }

            const opensAt = patch.opens_at === undefined ? locked.opensAt : patch.opens_at;
            const closesAt = patch.closes_at === undefined ? locked.closesAt : patch.closes_at;

            if (opensAt && closesAt && closesAt <= opensAt) {
              return yield* new CompetitionWindowInvalid();
            }

            const inSequence = patch.topics_in_sequence ?? locked.topicsInSequence;

            const minutesPerTopic =
              patch.minutes_per_topic === undefined ? locked.minutesPerTopic : patch.minutes_per_topic;

            if (minutesPerTopic !== null && !inSequence) {
              return yield* new TimeLimitNeedsSequence();
            }

            const renamedSlug = patch.name === undefined ? undefined : slugOf(patch.name);

            const slug =
              renamedSlug && locked.publishedAt === null && renamedSlug !== locked.slug ? renamedSlug : undefined;

            const [competition] = yield* database.queryUnique(
              (db) =>
                db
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
                    validationRules: patch.validation_rules,
                    contactSheetConfig: patch.contact_sheet_config,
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

            if (
              patch.validation_rules !== undefined ||
              patch.opens_at !== undefined ||
              patch.closes_at !== undefined ||
              patch.topics_in_sequence !== undefined ||
              patch.minutes_per_topic !== undefined
            ) {
              yield* revalidateCompetition(id);
            }

            return normalizeCompetition(competition);
          }),
        );
      });

      const publish = Effect.fn("CompetitionsService.publish")(function* (caller: User, id: string) {
        yield* writable(caller, id);

        return yield* database.transaction(
          Effect.gen(function* () {
            const locked = yield* lockCompetition(id);

            if (!locked) {
              return yield* new CompetitionNotFound();
            }

            const topic = yield* database.firstRow((db) =>
              db
                .select({ id: model.topics.id })
                .from(model.topics)
                .where(and(eq(model.topics.competitionId, id), isNull(model.topics.deletedAt)))
                .limit(1),
            );

            if (!topic) {
              return yield* new CompetitionHasNoTopics();
            }

            const published = yield* database.firstRowOrFail(
              (db) =>
                db
                  .update(model.competitions)
                  .set({ publishedAt: sql`coalesce(${model.competitions.publishedAt}, now())` })
                  .where(and(eq(model.competitions.id, id), isNull(model.competitions.deletedAt)))
                  .returning(columns),
              () => new CompetitionNotFound(),
            );

            return normalizeCompetition(published);
          }),
        );
      });

      const unpublish = Effect.fn("CompetitionsService.unpublish")(function* (caller: User, id: string) {
        yield* writable(caller, id);

        return yield* database.transaction(
          Effect.gen(function* () {
            const locked = yield* lockCompetition(id);

            if (!locked) {
              return yield* new CompetitionNotFound();
            }

            const participant = yield* database.firstRow((db) =>
              db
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

            const unpublished = yield* database.firstRowOrFail(
              (db) =>
                db
                  .update(model.competitions)
                  .set({ publishedAt: null })
                  .where(and(eq(model.competitions.id, id), isNull(model.competitions.deletedAt)))
                  .returning(columns),
              () => new CompetitionNotFound(),
            );

            return normalizeCompetition(unpublished);
          }),
        );
      });

      const remove = Effect.fn("CompetitionsService.remove")(function* (caller: User, id: string) {
        yield* writable(caller, id);

        yield* database.query((db) =>
          db
            .update(model.competitions)
            .set({ deletedAt: sql`now()` })
            .where(and(eq(model.competitions.id, id), isNull(model.competitions.deletedAt))),
        );
      });

      return CompetitionsService.of({
        list,
        get,
        getBySlug,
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
