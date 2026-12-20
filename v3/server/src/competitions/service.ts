import { resolveContactSheetConfig } from "@blikka/photos/contactSheet";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, sql, type SQLWrapper } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import { ProgressService, storedStatus } from "../participants/ProgressService.ts";
import { ValidationsService } from "../validations/service.ts";
import type { OrganizationNotFound } from "../organizations/schemas.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { CompetitionRepo } from "./CompetitionRepo.ts";
import {
  buildOverviewPace,
  computeUploadRatePerMin,
  OVERVIEW_PACE_BUCKET_MS,
  summarizePeerScores,
} from "./overviewPace.ts";
import {
  type Competition,
  type CompetitionCreate,
  CompetitionHasNoTopics,
  CompetitionHasParticipants,
  CompetitionNameTaken,
  CompetitionNotFound,
  CompetitionOpen,
  type CompetitionOverview,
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
    readonly overview: (caller: User, id: string) => Effect.Effect<CompetitionOverview, CompetitionNotFound>;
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

      const loadPeerVoting = Effect.fn("CompetitionsService.loadPeerVoting")(function* (
        competitionId: string,
        roundId: string,
      ) {
        const concurrency = yield* database.concurrency;

        const [eligibleRow, votedRow, scoreRows, pendingVoters] = yield* Effect.all(
          [
            database.firstRow((db) =>
              db
                .select({ count: sql<number>`count(*)::int` })
                .from(model.participants)
                .where(
                  and(
                    eq(model.participants.competitionId, competitionId),
                    isNull(model.participants.deletedAt),
                    isNotNull(model.participants.registeredAt),
                  ),
                ),
            ),
            database.firstRow((db) =>
              db
                .select({ count: sql<number>`count(*)::int` })
                .from(model.ballots)
                .innerJoin(
                  model.participants,
                  and(eq(model.participants.id, model.ballots.participantId), isNull(model.participants.deletedAt)),
                )
                .where(and(eq(model.ballots.roundId, roundId), isNotNull(model.ballots.submittedAt))),
            ),
            database.query((db) =>
              db
                .select({
                  picks: sql<number>`count(*)::int`,
                  topPicks: sql<number>`(count(*) filter (where ${model.votes.rank} = 1))::int`,
                })
                .from(model.votes)
                .innerJoin(model.ballots, eq(model.ballots.id, model.votes.ballotId))
                .innerJoin(
                  model.participants,
                  and(eq(model.participants.id, model.ballots.participantId), isNull(model.participants.deletedAt)),
                )
                .where(and(eq(model.ballots.roundId, roundId), isNotNull(model.ballots.submittedAt)))
                .groupBy(model.votes.entryId),
            ),
            database.query((db) =>
              db
                .select({
                  id: model.participants.id,
                  reference: model.participants.reference,
                  first_name: model.participants.firstName,
                  last_name: model.participants.lastName,
                })
                .from(model.participants)
                .leftJoin(
                  model.ballots,
                  and(eq(model.ballots.roundId, roundId), eq(model.ballots.participantId, model.participants.id)),
                )
                .where(
                  and(
                    eq(model.participants.competitionId, competitionId),
                    isNull(model.participants.deletedAt),
                    isNotNull(model.participants.registeredAt),
                    isNull(model.ballots.submittedAt),
                  ),
                )
                .orderBy(asc(model.participants.reference), asc(model.participants.id))
                .limit(6),
            ),
          ],
          { concurrency },
        );

        const { tiedAtTop, topScore } = summarizePeerScores(scoreRows);

        return {
          round_id: roundId,
          eligible: eligibleRow?.count ?? 0,
          voted: votedRow?.count ?? 0,
          tied_at_top: tiedAtTop,
          top_score: topScore,
          pending_voters: pendingVoters,
        };
      });

      const overview = Effect.fn("CompetitionsService.overview")(function* (caller: User, id: string) {
        const competition = yield* get(caller, id);
        const now = new Date();
        const status = storedStatus(now);
        const recentWindowMinutes = 15;
        const recentWindowStart = new Date(now.getTime() - recentWindowMinutes * 60_000);
        const bucketSeconds = sql.raw(String(OVERVIEW_PACE_BUCKET_MS / 1000));
        const submissionBucketExpr = sql<number>`floor(extract(epoch from ${model.submissions.createdAt}) / ${bucketSeconds})::int`;
        const findingBucketExpr = sql<number>`floor(extract(epoch from ${model.validationFindings.createdAt}) / ${bucketSeconds})::int`;
        const concurrency = yield* database.concurrency;

        const [recentUploadsRow, uploadBuckets, errorBuckets, classRows, findingsCountRow, findingRows, peerRound] =
          yield* Effect.all(
            [
              database.firstRow((db) =>
                db
                  .select({ count: sql<number>`count(*)::int` })
                  .from(model.submissions)
                  .innerJoin(
                    model.participants,
                    and(
                      eq(model.participants.id, model.submissions.participantId),
                      eq(model.participants.competitionId, id),
                      isNull(model.participants.deletedAt),
                    ),
                  )
                  .innerJoin(
                    model.topics,
                    and(eq(model.topics.id, model.submissions.topicId), isNull(model.topics.deletedAt)),
                  )
                  .where(
                    and(gte(model.submissions.createdAt, recentWindowStart), lte(model.submissions.createdAt, now)),
                  ),
              ),
              database.query((db) =>
                db
                  .select({
                    bucket: submissionBucketExpr,
                    count: sql<number>`count(*)::int`,
                  })
                  .from(model.submissions)
                  .innerJoin(
                    model.participants,
                    and(
                      eq(model.participants.id, model.submissions.participantId),
                      eq(model.participants.competitionId, id),
                      isNull(model.participants.deletedAt),
                    ),
                  )
                  .innerJoin(
                    model.topics,
                    and(eq(model.topics.id, model.submissions.topicId), isNull(model.topics.deletedAt)),
                  )
                  .groupBy(submissionBucketExpr)
                  .orderBy(submissionBucketExpr),
              ),
              database.query((db) =>
                db
                  .select({
                    bucket: findingBucketExpr,
                    count: sql<number>`count(*)::int`,
                  })
                  .from(model.validationFindings)
                  .innerJoin(
                    model.participants,
                    and(
                      eq(model.participants.id, model.validationFindings.participantId),
                      isNull(model.participants.deletedAt),
                    ),
                  )
                  .where(
                    and(
                      eq(model.validationFindings.competitionId, id),
                      isNull(model.validationFindings.overruledAt),
                      eq(model.validationFindings.outcome, "failed"),
                    ),
                  )
                  .groupBy(findingBucketExpr)
                  .orderBy(findingBucketExpr),
              ),
              database.query((db) =>
                db
                  .select({
                    id: model.classes.id,
                    name: model.classes.name,
                    participants: sql<number>`count(${model.participants.id})::int`,
                    finished: sql<number>`(count(${model.participants.id}) filter (where ${status} = 'finished'))::int`,
                    flag_count: sql<number>`coalesce(sum(${model.participants.validationFlagCount}), 0)::int`,
                  })
                  .from(model.classes)
                  .leftJoin(
                    model.participants,
                    and(eq(model.participants.classId, model.classes.id), isNull(model.participants.deletedAt)),
                  )
                  .where(and(eq(model.classes.competitionId, id), isNull(model.classes.deletedAt)))
                  .groupBy(model.classes.id)
                  .orderBy(asc(model.classes.firstPosition), asc(model.classes.name)),
              ),
              database.firstRow((db) =>
                db
                  .select({ count: sql<number>`count(*)::int` })
                  .from(model.validationFindings)
                  .innerJoin(
                    model.participants,
                    and(
                      eq(model.participants.id, model.validationFindings.participantId),
                      isNull(model.participants.deletedAt),
                    ),
                  )
                  .where(
                    and(
                      eq(model.validationFindings.competitionId, id),
                      isNull(model.validationFindings.overruledAt),
                      eq(model.validationFindings.outcome, "failed"),
                    ),
                  ),
              ),
              database.query((db) =>
                db
                  .select({
                    id: model.validationFindings.id,
                    participant_id: model.participants.id,
                    reference: model.participants.reference,
                    first_name: model.participants.firstName,
                    last_name: model.participants.lastName,
                    rule: model.validationFindings.rule,
                    code: model.validationFindings.code,
                    severity: model.validationFindings.severity,
                    created_at: model.validationFindings.createdAt,
                  })
                  .from(model.validationFindings)
                  .innerJoin(
                    model.participants,
                    and(
                      eq(model.participants.id, model.validationFindings.participantId),
                      isNull(model.participants.deletedAt),
                    ),
                  )
                  .where(
                    and(
                      eq(model.validationFindings.competitionId, id),
                      isNull(model.validationFindings.overruledAt),
                      eq(model.validationFindings.outcome, "failed"),
                    ),
                  )
                  .orderBy(
                    sql`case when ${model.validationFindings.severity} = 'error' then 0 else 1 end asc`,
                    desc(model.validationFindings.createdAt),
                    asc(model.validationFindings.id),
                  )
                  .limit(6),
              ),
              database.firstRow((db) =>
                db
                  .select({ id: model.rounds.id })
                  .from(model.rounds)
                  .where(
                    and(
                      eq(model.rounds.competitionId, id),
                      eq(model.rounds.voters, "participants"),
                      isNull(model.rounds.deletedAt),
                      ne(model.rounds.status, "draft"),
                    ),
                  )
                  .orderBy(
                    sql`case when ${model.rounds.status} = 'open' then 0 else 1 end asc`,
                    desc(model.rounds.position),
                    desc(model.rounds.createdAt),
                  )
                  .limit(1),
              ),
            ],
            { concurrency },
          );

        const peerVoting = peerRound ? yield* loadPeerVoting(id, peerRound.id) : null;

        const pace = buildOverviewPace({
          opensAt: competition.opens_at,
          closesAt: competition.closes_at,
          timeZone: competition.time_zone,
          now,
          uploadBuckets,
          errorBuckets,
        });

        return {
          upload_rate_per_min: computeUploadRatePerMin(recentUploadsRow?.count ?? 0, recentWindowMinutes),
          pace,
          classes: classRows,
          open_findings_count: findingsCountRow?.count ?? 0,
          validation_issues: findingRows.map((row) => ({
            id: row.id,
            participant_id: row.participant_id,
            reference: row.reference,
            first_name: row.first_name,
            last_name: row.last_name,
            rule: row.rule,
            code: row.code,
            severity: row.severity === "error" ? "critical" : "warning",
            created_at: row.created_at,
          })),
          peer_voting: peerVoting,
        } satisfies CompetitionOverview;
      });

      return CompetitionsService.of({
        list,
        get,
        getBySlug,
        overview,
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
