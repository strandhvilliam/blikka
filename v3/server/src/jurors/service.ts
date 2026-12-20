import { and, asc, count, eq, inArray, isNull, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { JUROR_TOKEN_PREFIX } from "../auth/BallotSession.ts";
import { hashTokenEffect, newToken } from "../auth/tokens.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { Email } from "../email/Email.ts";
import { jurorInvitationEmail } from "../email/templates.ts";
import { WebsiteUrl } from "../kit/WebsiteUrl.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import { MediaService } from "../media/service.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { RoundNotFound } from "../rounds/schemas.ts";
import { reportErrorIfScoped } from "../sentry/SentryScope.ts";
import {
  type Juror,
  JurorAlreadyInvited,
  type JurorCreate,
  JurorNotFound,
  type JurorRoundSummary,
  type JurorUpdate,
  type JurorVoteEntry,
  type JurorVoteList,
  type JurorWithToken,
  NotJuryRound,
} from "./schemas.ts";

const { ballots, jurors, participants, photos, roundEntries, roundJurors, rounds, submissions, topics, votes } = model;

type JurorRow = {
  id: string;
  competitionId: string;
  name: string;
  email: string | null;
  invitedAt: Date | null;
  lastSeenAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const jurorColumns = {
  id: jurors.id,
  competitionId: jurors.competitionId,
  name: jurors.name,
  email: jurors.email,
  invitedAt: jurors.invitedAt,
  lastSeenAt: jurors.lastSeenAt,
  createdAt: jurors.createdAt,
  updatedAt: jurors.updatedAt,
};

export class JurorsService extends Context.Service<
  JurorsService,
  {
    readonly list: (
      caller: User,
      query?: { readonly competition_id?: string } & PageParams,
    ) => Effect.Effect<Paginated<Juror>>;
    readonly get: (caller: User, id: string) => Effect.Effect<Juror, JurorNotFound>;
    readonly votes: (caller: User, id: string) => Effect.Effect<JurorVoteList, JurorNotFound>;
    readonly invite: (
      caller: User,
      input: JurorCreate,
    ) => Effect.Effect<
      JurorWithToken,
      CompetitionNotFound | PermissionDenied | RoundNotFound | NotJuryRound | JurorAlreadyInvited
    >;
    readonly update: (
      caller: User,
      id: string,
      patch: JurorUpdate,
    ) => Effect.Effect<Juror, JurorNotFound | PermissionDenied | RoundNotFound | NotJuryRound | JurorAlreadyInvited>;
    readonly renewToken: (caller: User, id: string) => Effect.Effect<JurorWithToken, PermissionDenied | JurorNotFound>;
    readonly revoke: (caller: User, id: string) => Effect.Effect<void, PermissionDenied | JurorNotFound>;
  }
>()("blikka/jurors/JurorsService") {
  static readonly layer = Layer.effect(
    JurorsService,
    Effect.gen(function* () {
      const database = yield* Db;
      const emailService = yield* Email;
      const media = yield* MediaService;
      const websiteURL = yield* WebsiteUrl;
      const { authorize, authorizeCompetition, selectAccessibleCompetitionIds } = yield* PermissionsService;

      const readable = (caller: User) =>
        and(
          inArray(jurors.competitionId, selectAccessibleCompetitionIds(caller, "judging:read")),
          isNull(jurors.revokedAt),
        );

      const loadWritableJuror = Effect.fn("JurorsService.loadWritableJuror")(function* (caller: User, id: string) {
        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                ...jurorColumns,
                organizationId: model.competitions.organizationId,
                competitionName: model.competitions.name,
                organizationName: model.organizations.name,
                organizationAvatarKey: model.organizations.avatarKey,
              })
              .from(jurors)
              .innerJoin(model.competitions, eq(model.competitions.id, jurors.competitionId))
              .innerJoin(model.organizations, eq(model.organizations.id, model.competitions.organizationId))
              .where(and(eq(jurors.id, id), isNull(jurors.revokedAt), isNull(model.competitions.deletedAt))),
          () => new JurorNotFound(),
        );

        yield* authorize(caller, "judging:write", row.organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => new JurorNotFound()),
        );

        return row;
      });

      const sendJurorLinkEmail = Effect.fn("JurorsService.sendJurorLinkEmail")(function* (
        juror: Juror,
        token: string,
        competitionName: string,
        organizationName: string,
        organizationAvatarKey: string | null,
        renewed: boolean,
      ) {
        if (juror.email === null) {
          return;
        }

        const organizationAvatarUrl = organizationAvatarKey
          ? yield* media.publicUrl("avatar-png", organizationAvatarKey)
          : null;

        const rendered = jurorInvitationEmail({
          jurorName: juror.name,
          competitionName,
          organizationName,
          organizationAvatarUrl,
          roundNames: juror.rounds.map((round) => round.round_name),
          judgeUrl: `${websiteURL}/judge/${token}`,
          renewed,
        });

        const category = renewed ? "juror-renew" : "juror-invite";

        yield* emailService
          .send({
            to: juror.email,
            ...rendered,
            idempotencyKey: `${category}/${juror.id}/${juror.invited_at?.toISOString() ?? token.slice(-12)}`,
            tags: [
              { name: "category", value: category },
              { name: "competition_id", value: juror.competition_id },
            ],
          })
          .pipe(Effect.catchTag("EmailSendError", (error) => reportErrorIfScoped(error)));
      });

      const verifyJuryRounds = Effect.fn("JurorsService.verifyJuryRounds")(function* (
        competitionId: string,
        roundIds: ReadonlyArray<string>,
      ) {
        const uniqueIds = [...new Set(roundIds)];

        if (uniqueIds.length === 0) {
          const empty: Array<string> = [];

          return empty;
        }

        const rows = yield* database.query((db) =>
          db
            .select({ id: rounds.id, voters: rounds.voters })
            .from(rounds)
            .where(
              and(eq(rounds.competitionId, competitionId), inArray(rounds.id, uniqueIds), isNull(rounds.deletedAt)),
            ),
        );

        if (rows.length !== uniqueIds.length) {
          return yield* new RoundNotFound();
        }

        if (rows.some((row) => row.voters !== "jury")) {
          return yield* new NotJuryRound();
        }

        return uniqueIds;
      });

      const hydrateJurors = Effect.fn("JurorsService.hydrateJurors")(function* (rows: ReadonlyArray<JurorRow>) {
        if (rows.length === 0) {
          const empty: Array<Juror> = [];

          return empty;
        }

        const jurorIds = rows.map((row) => row.id);

        const assignmentRows = yield* database.query((db) =>
          db
            .select({
              jurorId: roundJurors.jurorId,
              roundId: rounds.id,
              roundName: rounds.name,
              status: rounds.status,
              target: rounds.target,
              shortlistSize: rounds.shortlistSize,
              ranking: rounds.ranking,
              closesAt: rounds.closesAt,
              submittedAt: ballots.submittedAt,
              votes: sql<number>`coalesce((
                select count(*)::int from ${votes} v
                inner join ${roundEntries} re on re.id = v.entry_id
                inner join ${participants} p on p.id = re.participant_id and p.deleted_at is null
                where v.ballot_id = ${ballots.id}
              ), 0)`,
            })
            .from(roundJurors)
            .innerJoin(rounds, and(eq(rounds.id, roundJurors.roundId), isNull(rounds.deletedAt)))
            .leftJoin(ballots, and(eq(ballots.roundId, roundJurors.roundId), eq(ballots.jurorId, roundJurors.jurorId)))
            .where(inArray(roundJurors.jurorId, jurorIds))
            .orderBy(asc(rounds.position), asc(rounds.createdAt), asc(rounds.id)),
        );

        const byJuror = new Map<string, Array<JurorRoundSummary>>();

        for (const row of assignmentRows) {
          const list = byJuror.get(row.jurorId) ?? [];
          list.push({
            round_id: row.roundId,
            round_name: row.roundName,
            status: row.status,
            target: row.target,
            shortlist_size: row.shortlistSize,
            ranking: row.ranking,
            votes: row.votes,
            submitted_at: row.submittedAt,
            closes_at: row.closesAt,
          });
          byJuror.set(row.jurorId, list);
        }

        return rows.map((row): Juror => ({
          id: row.id,
          competition_id: row.competitionId,
          name: row.name,
          email: row.email,
          invited_at: row.invitedAt,
          last_seen_at: row.lastSeenAt,
          rounds: byJuror.get(row.id) ?? [],
          created_at: row.createdAt,
          updated_at: row.updatedAt,
        }));
      });

      const hydrateOne = (row: JurorRow) => hydrateJurors([row]).pipe(Effect.map((items) => items[0]!));

      const list = Effect.fn("JurorsService.list")(function* (
        caller: User,
        query?: { readonly competition_id?: string } & PageParams,
      ) {
        const filters = [readable(caller)];

        if (query?.competition_id) {
          filters.push(eq(jurors.competitionId, query.competition_id));
        }

        const where = and(...filters);

        const page = yield* database.paginate(query, {
          count: (db) => db.select({ count: count() }).from(jurors).where(where),
          items: (db, { limit, offset }) =>
            db
              .select(jurorColumns)
              .from(jurors)
              .where(where)
              .orderBy(asc(jurors.createdAt), asc(jurors.id))
              .limit(limit)
              .offset(offset),
        });

        const items = yield* hydrateJurors(page.items);

        return { items, pagination: page.pagination };
      });

      const get = Effect.fn("JurorsService.get")(function* (caller: User, id: string) {
        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select(jurorColumns)
              .from(jurors)
              .where(and(eq(jurors.id, id), readable(caller))),
          () => new JurorNotFound(),
        );

        return yield* hydrateOne(row);
      });

      const getVotes = Effect.fn("JurorsService.votes")(function* (caller: User, id: string) {
        yield* database.firstRowOrFail(
          (db) =>
            db
              .select({ id: jurors.id })
              .from(jurors)
              .where(and(eq(jurors.id, id), readable(caller))),
          () => new JurorNotFound(),
        );

        const rows = yield* database.query((db) =>
          db
            .select({
              round_id: rounds.id,
              round_name: rounds.name,
              target: rounds.target,
              ranking: rounds.ranking,
              entry_id: roundEntries.id,
              entry_number: roundEntries.entryNumber,
              submission_id: roundEntries.submissionId,
              participant_id: participants.id,
              participant_first_name: participants.firstName,
              participant_last_name: participants.lastName,
              participant_reference: participants.reference,
              photoObjectKey: photos.objectKey,
              rank: votes.rank,
              note: votes.note,
            })
            .from(votes)
            .innerJoin(ballots, eq(ballots.id, votes.ballotId))
            .innerJoin(rounds, and(eq(rounds.id, ballots.roundId), isNull(rounds.deletedAt)))
            .innerJoin(roundEntries, eq(roundEntries.id, votes.entryId))
            .innerJoin(
              participants,
              and(eq(participants.id, roundEntries.participantId), isNull(participants.deletedAt)),
            )
            .leftJoin(submissions, eq(submissions.id, roundEntries.submissionId))
            .leftJoin(photos, eq(photos.id, submissions.photoId))
            .where(eq(ballots.jurorId, id))
            .orderBy(
              asc(rounds.position),
              asc(rounds.createdAt),
              sql`${votes.rank} asc nulls last`,
              asc(roundEntries.entryNumber),
            ),
        );

        const seriesParticipantIds = [
          ...new Set(rows.filter((row) => row.photoObjectKey === null).map((row) => row.participant_id)),
        ];

        const coverObjectKeyByParticipant = new Map<string, string>();

        if (seriesParticipantIds.length > 0) {
          const coverRows = yield* database.query((db) =>
            db
              .select({
                participantId: submissions.participantId,
                objectKey: photos.objectKey,
              })
              .from(submissions)
              .innerJoin(topics, and(eq(topics.id, submissions.topicId), isNull(topics.deletedAt)))
              .innerJoin(photos, eq(photos.id, submissions.photoId))
              .where(inArray(submissions.participantId, seriesParticipantIds))
              .orderBy(asc(topics.position), asc(submissions.createdAt)),
          );

          for (const row of coverRows) {
            if (!coverObjectKeyByParticipant.has(row.participantId)) {
              coverObjectKeyByParticipant.set(row.participantId, row.objectKey);
            }
          }
        }

        const items = yield* Effect.forEach(
          rows,
          (row) =>
            Effect.gen(function* () {
              const objectKey = row.photoObjectKey ?? coverObjectKeyByParticipant.get(row.participant_id) ?? null;

              const [thumbUrl, viewUrl] =
                objectKey !== null
                  ? yield* Effect.all([media.signUrl("thumb", objectKey), media.signUrl("view", objectKey)], {
                      concurrency: 2,
                    })
                  : ([null, null] as const);

              return {
                round_id: row.round_id,
                round_name: row.round_name,
                target: row.target,
                ranking: row.ranking,
                entry_id: row.entry_id,
                entry_number: row.entry_number,
                submission_id: row.submission_id,
                participant_id: row.participant_id,
                participant_first_name: row.participant_first_name,
                participant_last_name: row.participant_last_name,
                participant_reference: row.participant_reference,
                thumb_url: thumbUrl,
                view_url: viewUrl,
                rank: row.rank,
                note: row.note,
              } satisfies JurorVoteEntry;
            }),
          { concurrency: 16 },
        );

        return { items };
      });

      const invite = Effect.fn("JurorsService.invite")(function* (caller: User, input: JurorCreate) {
        yield* authorizeCompetition(caller, "judging:write", input.competition_id);

        const competition = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                name: model.competitions.name,
                organizationName: model.organizations.name,
                organizationAvatarKey: model.organizations.avatarKey,
              })
              .from(model.competitions)
              .innerJoin(model.organizations, eq(model.organizations.id, model.competitions.organizationId))
              .where(and(eq(model.competitions.id, input.competition_id), isNull(model.competitions.deletedAt))),
          () => new CompetitionNotFound(),
        );

        const validRoundIds = input.round_ids ? yield* verifyJuryRounds(input.competition_id, input.round_ids) : [];
        const normalizedEmail = input.email ? input.email.toLowerCase() : null;
        const token = newToken(JUROR_TOKEN_PREFIX);
        const tokenHash = yield* hashTokenEffect(token);

        const created = yield* database.transaction(
          Effect.gen(function* () {
            const [inserted] = yield* database.queryUnique(
              (db) =>
                db
                  .insert(jurors)
                  .values({
                    competitionId: input.competition_id,
                    name: input.name,
                    email: normalizedEmail,
                    tokenHash,
                    invitedAt: sql`now()`,
                  })
                  .returning(jurorColumns),
              {
                jurors_competition_id_email_unique: () => new JurorAlreadyInvited(),
              },
            );

            if (validRoundIds.length > 0) {
              yield* database.query((db) =>
                db
                  .insert(roundJurors)
                  .values(validRoundIds.map((roundId) => ({ roundId, jurorId: inserted!.id })))
                  .onConflictDoNothing(),
              );
            }

            return inserted!;
          }),
        );

        const juror = yield* hydrateOne(created);

        yield* sendJurorLinkEmail(
          juror,
          token,
          competition.name,
          competition.organizationName,
          competition.organizationAvatarKey,
          false,
        );

        return { juror, token };
      });

      const update = Effect.fn("JurorsService.update")(function* (caller: User, id: string, patch: JurorUpdate) {
        const existing = yield* loadWritableJuror(caller, id);

        const validRoundIds =
          patch.round_ids !== undefined ? yield* verifyJuryRounds(existing.competitionId, patch.round_ids) : undefined;

        const normalizedEmail =
          patch.email !== undefined ? (patch.email ? patch.email.toLowerCase() : null) : existing.email;

        const updated = yield* database.transaction(
          Effect.gen(function* () {
            const [row] = yield* database.queryUnique(
              (db) =>
                db
                  .update(jurors)
                  .set({
                    name: patch.name ?? existing.name,
                    email: normalizedEmail,
                  })
                  .where(eq(jurors.id, id))
                  .returning(jurorColumns),
              {
                jurors_competition_id_email_unique: () => new JurorAlreadyInvited(),
              },
            );

            if (validRoundIds !== undefined) {
              yield* database.query((db) => db.delete(roundJurors).where(eq(roundJurors.jurorId, id)));

              if (validRoundIds.length > 0) {
                yield* database.query((db) =>
                  db
                    .insert(roundJurors)
                    .values(validRoundIds.map((roundId) => ({ roundId, jurorId: id })))
                    .onConflictDoNothing(),
                );
              }
            }

            return row!;
          }),
        );

        return yield* hydrateOne(updated);
      });

      const renewToken = Effect.fn("JurorsService.renewToken")(function* (caller: User, id: string) {
        const existing = yield* loadWritableJuror(caller, id);

        const token = newToken(JUROR_TOKEN_PREFIX);
        const tokenHash = yield* hashTokenEffect(token);

        const updated = yield* database.returningOne((db) =>
          db
            .update(jurors)
            .set({ tokenHash, invitedAt: sql`now()` })
            .where(eq(jurors.id, id))
            .returning(jurorColumns),
        );

        const juror = yield* hydrateOne(updated);

        yield* sendJurorLinkEmail(
          juror,
          token,
          existing.competitionName,
          existing.organizationName,
          existing.organizationAvatarKey,
          true,
        );

        return { juror, token };
      });

      const revoke = Effect.fn("JurorsService.revoke")(function* (caller: User, id: string) {
        yield* loadWritableJuror(caller, id);

        yield* database.transaction(
          Effect.gen(function* () {
            yield* database.query((db) => db.delete(roundJurors).where(eq(roundJurors.jurorId, id)));

            yield* database.query((db) =>
              db
                .update(jurors)
                .set({ revokedAt: sql`now()`, tokenHash: null })
                .where(eq(jurors.id, id)),
            );
          }),
        );
      });

      return JurorsService.of({
        list,
        get,
        votes: getVotes,
        invite,
        update,
        renewToken,
        revoke,
      });
    }),
  );
}
