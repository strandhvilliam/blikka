import { type SQL, and, asc, eq, exists, inArray, isNotNull, isNull, not, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { GUEST_TOKEN_PREFIX } from "../auth/LiveSession.ts";
import { hashTokenEffect, newToken } from "../auth/tokens.ts";
import { ClassNotFound } from "../classes/schemas.ts";
import { CompetitionRepo } from "../competitions/CompetitionRepo.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { orderBySort } from "../db/sorting.ts";
import { DivisionNotFound } from "../divisions/schemas.ts";
import { Email } from "../email/Email.ts";
import { participantGuestLinkEmail } from "../email/templates.ts";
import { WebsiteUrl } from "../kit/WebsiteUrl.ts";
import { paginationOf } from "../kit/pagination.ts";
import { MediaService } from "../media/service.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { statusAt } from "../topics/availableTopics.ts";
import { splitName } from "./name.ts";
import { nextReference, parseReference, ParticipantRepo } from "./ParticipantRepo.ts";
import { ProgressService, statusOf, storedStatus } from "./ProgressService.ts";
import {
  AlreadyRegistered,
  type Participant,
  type ParticipantCreate,
  type ParticipantList,
  type ParticipantListQuery,
  ParticipantNotFound,
  ParticipantNotRegistered,
  ParticipantSignedIn,
  participantSorting,
  type ParticipantUpdate,
  ReferenceRequired,
  ReferenceTaken,
} from "./schemas.ts";

export { nextReference, parseReference };

const { participants } = model;

const noteAuthor = alias(model.user, "note_author");

const columns = {
  id: participants.id,
  competition_id: participants.competitionId,
  first_name: participants.firstName,
  last_name: participants.lastName,
  email: participants.email,
  class_id: participants.classId,
  division_id: participants.divisionId,
  reference: participants.reference,
  signed_in: sql<boolean>`${participants.userId} is not null`,
  registered_at: participants.registeredAt,
  terms_accepted_at: participants.termsAcceptedAt,
  organizer_terms_version: model.organizationTermsVersions.version,
  platform_terms_version: participants.platformTermsVersion,
  validation_status: participants.validationStatus,
  validation_flag_count: participants.validationFlagCount,
  note: participants.note,
  note_updated_at: participants.noteUpdatedAt,
  note_updated_by: noteAuthor.name,
  created_at: participants.createdAt,
  updated_at: participants.updatedAt,
};

export class ParticipantsService extends Context.Service<
  ParticipantsService,
  {
    readonly list: (caller: User, query: ParticipantListQuery) => Effect.Effect<ParticipantList>;
    readonly get: (caller: User, id: string) => Effect.Effect<Participant, ParticipantNotFound>;
    readonly create: (
      caller: User,
      input: ParticipantCreate,
    ) => Effect.Effect<
      Participant,
      | PermissionDenied
      | CompetitionNotFound
      | ReferenceRequired
      | ClassNotFound
      | DivisionNotFound
      | ReferenceTaken
      | AlreadyRegistered
    >;
    readonly update: (
      caller: User,
      id: string,
      patch: ParticipantUpdate,
    ) => Effect.Effect<Participant, PermissionDenied | ParticipantNotFound | ReferenceTaken>;
    readonly remove: (caller: User, id: string) => Effect.Effect<void, PermissionDenied | ParticipantNotFound>;
    readonly resendGuestLink: (
      caller: User,
      id: string,
    ) => Effect.Effect<void, PermissionDenied | ParticipantNotFound | ParticipantSignedIn | ParticipantNotRegistered>;
    readonly claimGuestParticipants: (userId: string) => Effect.Effect<void>;
  }
>()("blikka/participants/ParticipantsService") {
  static readonly layer = Layer.effect(
    ParticipantsService,
    Effect.gen(function* () {
      const database = yield* Db;
      const emailService = yield* Email;
      const media = yield* MediaService;
      const websiteURL = yield* WebsiteUrl;
      const { authorize, authorizeCompetition, selectAccessibleCompetitionIds } = yield* PermissionsService;

      const { hasLiveClass, hasLiveDivision, lockCompetitionForNoKeyUpdate, lockReferenceAllocation } =
        yield* CompetitionRepo;

      const { isReferenceTaken } = yield* ParticipantRepo;
      const { loadWindows } = yield* ProgressService;

      const withProgress = Effect.fn("ParticipantsService.withProgress")(function* (
        rows: ReadonlyArray<
          Omit<Participant, "submissions" | "topics" | "open_until" | "last_submitted_at" | "status">
        >,
        now: Date,
      ) {
        const loaded = yield* loadWindows(rows);

        return rows.map((row): Participant => {
          const { windows, submissions, lastSubmittedAt } = loaded.get(row.id)!;
          const topics = windows.map((window) => statusAt(window, now));

          const deadlines = windows.flatMap((window, index) =>
            topics[index] === "open" && window.deadline ? [window.deadline.getTime()] : [],
          );

          return {
            ...row,
            submissions: submissions.length,
            topics,
            open_until: deadlines.length > 0 ? new Date(Math.min(...deadlines)) : null,
            last_submitted_at: lastSubmittedAt,
            status: statusOf(row.registered_at, topics),
          };
        });
      });

      const readable = (caller: User) =>
        and(
          inArray(participants.competitionId, selectAccessibleCompetitionIds(caller, "participants:read")),
          isNull(participants.deletedAt),
        );

      const list = Effect.fn("ParticipantsService.list")(function* (caller: User, query: ParticipantListQuery) {
        const filters = [readable(caller), eq(participants.competitionId, query.competition_id)];

        if (query.class_id === "none") {
          filters.push(isNull(participants.classId));
        } else if (query.class_id) {
          filters.push(eq(participants.classId, query.class_id));
        }

        if (query.division_id === "none") {
          filters.push(isNull(participants.divisionId));
        } else if (query.division_id) {
          filters.push(eq(participants.divisionId, query.division_id));
        }

        const where = and(...filters);
        const now = new Date();
        const status = storedStatus(now);

        const text = query.query?.trim() ?? "";

        const competition = text
          ? yield* database.firstRow((db) =>
              db
                .select({ referencePrefix: model.competitions.referencePrefix })
                .from(model.competitions)
                .where(and(eq(model.competitions.id, query.competition_id), isNull(model.competitions.deletedAt))),
            )
          : undefined;

        const reference = text ? parseReference(competition?.referencePrefix ?? null, text) : null;
        const found: SQL[] = [];

        if (query.status) {
          found.push(sql`${status} = ${query.status}`);
        }

        if (query.validation_status) {
          found.push(eq(participants.validationStatus, query.validation_status));
        }

        if (text) {
          found.push(
            or(
              reference === null ? undefined : eq(participants.reference, reference),
              // Every word in the first name, last name or email, so "Anna Berg" finds Anna Berg.
              and(
                ...text
                  .split(/\s+/)
                  .map((word) =>
                    or(
                      sql`strpos(lower(${participants.firstName}), lower(${word})) > 0`,
                      sql`strpos(lower(${participants.lastName}), lower(${word})) > 0`,
                      sql`strpos(lower(${participants.email}), lower(${word})) > 0`,
                    )!,
                  ),
              ),
            )!,
          );
        }

        const counted = (condition: SQL | undefined) => sql<number>`(count(*) filter (where ${condition}))::int`;

        const sort = orderBySort(participantSorting, query.sorting ?? "reference", {
          reference: sql`${participants.reference}`,
          // By last name, then first; a row with neither sorts by its email.
          name: sql`lower(coalesce(nullif(trim(${participants.lastName} || ' ' || ${participants.firstName}), ''), ${participants.email}))`,
          topics: sql`${participants.submissionCount}`,
          last_submitted_at: sql`coalesce(${participants.lastSubmittedAt}, ${participants.registeredAt})`,
        });

        const byProgress = sort.key !== "reference" && sort.key !== "name";

        // The number someone reads off a card comes first, above names and emails that contain it. Sorting by progress
        // keeps people who haven't registered at the bottom either way, and ties go by number.
        const order = [
          ...(reference === null ? [] : [sql`${participants.reference} = ${reference} desc`]),
          ...(byProgress ? [sql`${participants.registeredAt} is null`] : []),
          sort.sql,
          asc(participants.reference),
        ];

        const page = query.page ?? 1;
        const limit = query.limit ?? 50;
        const concurrency = yield* database.concurrency;

        const [counts, rows] = yield* Effect.all(
          [
            database.firstRow((db) =>
              db
                .select({
                  not_registered: counted(sql`${status} = 'not_registered'`),
                  not_started: counted(sql`${status} = 'not_started'`),
                  working: counted(sql`${status} = 'working'`),
                  finished: counted(sql`${status} = 'finished'`),
                  v_none: counted(eq(participants.validationStatus, "none")),
                  v_passed: counted(eq(participants.validationStatus, "passed")),
                  v_unverified: counted(eq(participants.validationStatus, "unverified")),
                  v_flagged: counted(eq(participants.validationStatus, "flagged")),
                  total: found.length > 0 ? counted(and(...found)) : sql<number>`count(*)::int`,
                })
                .from(participants)
                .where(where),
            ),
            database.query((db) =>
              db
                .select(columns)
                .from(participants)
                .leftJoin(noteAuthor, eq(noteAuthor.id, participants.noteUpdatedBy))
                .leftJoin(
                  model.organizationTermsVersions,
                  eq(model.organizationTermsVersions.id, participants.organizerTermsVersionId),
                )
                .where(and(where, ...found))
                .orderBy(...order)
                .limit(limit)
                .offset((page - 1) * limit),
            ),
          ],
          { concurrency },
        );

        const totals = counts ?? {
          not_registered: 0,
          not_started: 0,
          working: 0,
          finished: 0,
          v_none: 0,
          v_passed: 0,
          v_unverified: 0,
          v_flagged: 0,
          total: 0,
        };

        return {
          items: yield* withProgress(rows, now),
          pagination: paginationOf(totals.total, limit),
          statuses: {
            not_registered: totals.not_registered,
            not_started: totals.not_started,
            working: totals.working,
            finished: totals.finished,
          },
          validation_statuses: {
            none: totals.v_none,
            passed: totals.v_passed,
            unverified: totals.v_unverified,
            flagged: totals.v_flagged,
          },
        };
      });

      const get = Effect.fn("ParticipantsService.get")(function* (caller: User, id: string) {
        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select(columns)
              .from(participants)
              .leftJoin(noteAuthor, eq(noteAuthor.id, participants.noteUpdatedBy))
              .leftJoin(
                model.organizationTermsVersions,
                eq(model.organizationTermsVersions.id, participants.organizerTermsVersionId),
              )
              .where(and(readable(caller), eq(participants.id, id))),
          () => new ParticipantNotFound(),
        );

        const [participant] = yield* withProgress([row], new Date());

        return participant!;
      });

      const writable = Effect.fn("ParticipantsService.writable")(function* (caller: User, id: string) {
        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                organizationId: model.competitions.organizationId,
                competitionId: participants.competitionId,
              })
              .from(participants)
              .innerJoin(model.competitions, eq(model.competitions.id, participants.competitionId))
              .where(and(readable(caller), eq(participants.id, id))),
          () => new ParticipantNotFound(),
        );

        yield* authorize(caller, "participants:write", row.organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new ParticipantNotFound())),
        );

        return row;
      });

      // An organizer adds someone before the event, say from a ticket system. They aren't registered until they claim the
      // row. In an event where people type the number they were given, the organizer gives it too.
      const create = Effect.fn("ParticipantsService.create")(function* (caller: User, input: ParticipantCreate) {
        yield* authorizeCompetition(caller, "participants:write", input.competition_id);

        const competitionId = input.competition_id;
        const classId = input.class_id ?? null;
        const divisionId = input.division_id ?? null;

        const id = yield* database.transaction(
          Effect.gen(function* () {
            const locked = yield* lockCompetitionForNoKeyUpdate(competitionId);

            if (!locked) {
              return yield* new CompetitionNotFound();
            }

            if (locked.referenceMode === "typed" && input.reference === undefined) {
              return yield* new ReferenceRequired();
            }

            if (classId && !(yield* hasLiveClass(competitionId, classId))) {
              return yield* new ClassNotFound();
            }

            if (divisionId && !(yield* hasLiveDivision(competitionId, divisionId))) {
              return yield* new DivisionNotFound();
            }

            const { reference } = input;

            yield* lockReferenceAllocation(competitionId);

            if (reference !== undefined && (yield* isReferenceTaken(competitionId, reference))) {
              return yield* new ReferenceTaken();
            }

            const [created] = yield* database.queryUnique(
              (db) =>
                db
                  .insert(participants)
                  .values({
                    competitionId,
                    classId,
                    divisionId,
                    firstName: input.first_name,
                    lastName: input.last_name,
                    email: input.email.toLowerCase(),
                    reference: reference ?? nextReference(competitionId),
                    source: "organizer",
                  })
                  .returning({ id: participants.id }),
              {
                participants_competition_id_email_unique: () => new AlreadyRegistered(),
                participants_competition_id_reference_unique: () => new ReferenceTaken(),
              },
            );

            return created!.id;
          }),
        );

        return yield* get(caller, id).pipe(Effect.orDie);
      });

      const update = Effect.fn("ParticipantsService.update")(function* (
        caller: User,
        id: string,
        patch: ParticipantUpdate,
      ) {
        const { competitionId } = yield* writable(caller, id);
        const { reference, note } = patch;

        if (reference === undefined && note === undefined) {
          return yield* get(caller, id);
        }

        const notePatch =
          note === undefined
            ? {}
            : note === ""
              ? { note: "", noteUpdatedAt: null, noteUpdatedBy: null }
              : { note, noteUpdatedAt: sql`now()`, noteUpdatedBy: caller.id };

        if (reference !== undefined) {
          yield* database.transaction(
            Effect.gen(function* () {
              // The same lock registering takes, so a participant registering at this moment can't be given the same number.
              yield* lockCompetitionForNoKeyUpdate(competitionId);
              yield* lockReferenceAllocation(competitionId);

              if (yield* isReferenceTaken(competitionId, reference, id)) {
                return yield* new ReferenceTaken();
              }

              yield* database.query((db) =>
                db
                  .update(participants)
                  .set({ reference, ...notePatch })
                  .where(and(eq(participants.id, id), isNull(participants.deletedAt))),
              );
            }),
          );
        } else {
          yield* database.query((db) =>
            db
              .update(participants)
              .set(notePatch)
              .where(and(eq(participants.id, id), isNull(participants.deletedAt))),
          );
        }

        return yield* get(caller, id);
      });

      const remove = Effect.fn("ParticipantsService.remove")(function* (caller: User, id: string) {
        yield* writable(caller, id);

        yield* database.query((db) =>
          db
            .update(participants)
            .set({ deletedAt: sql`now()` })
            .where(and(eq(participants.id, id), isNull(participants.deletedAt))),
        );
      });

      const resendGuestLink = Effect.fn("ParticipantsService.resendGuestLink")(function* (caller: User, id: string) {
        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                id: participants.id,
                competitionId: participants.competitionId,
                organizationId: model.competitions.organizationId,
                competitionSlug: model.competitions.slug,
                competitionName: model.competitions.name,
                referencePrefix: model.competitions.referencePrefix,
                referenceDigits: model.competitions.referenceDigits,
                organizationName: model.organizations.name,
                organizationAvatarKey: model.organizations.avatarKey,
                firstName: participants.firstName,
                lastName: participants.lastName,
                email: participants.email,
                reference: participants.reference,
                userId: participants.userId,
                registeredAt: participants.registeredAt,
              })
              .from(participants)
              .innerJoin(model.competitions, eq(model.competitions.id, participants.competitionId))
              .innerJoin(model.organizations, eq(model.organizations.id, model.competitions.organizationId))
              .where(
                and(
                  readable(caller),
                  eq(participants.id, id),
                  isNull(model.competitions.deletedAt),
                  isNull(model.organizations.deletedAt),
                ),
              ),
          () => new ParticipantNotFound(),
        );

        yield* authorize(caller, "participants:write", row.organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new ParticipantNotFound())),
        );

        if (row.userId !== null) {
          return yield* new ParticipantSignedIn();
        }

        if (row.registeredAt === null) {
          return yield* new ParticipantNotRegistered();
        }

        const token = newToken(GUEST_TOKEN_PREFIX);
        const tokenHash = yield* hashTokenEffect(token);

        const updated = yield* database.firstRow((db) =>
          db
            .update(participants)
            .set({ guestTokenHash: tokenHash, updatedAt: sql`now()` })
            .where(
              and(
                eq(participants.id, id),
                isNull(participants.deletedAt),
                isNull(participants.userId),
                isNotNull(participants.registeredAt),
              ),
            )
            .returning({ id: participants.id }),
        );

        if (!updated) {
          return yield* new ParticipantSignedIn();
        }

        const organizationAvatarUrl = row.organizationAvatarKey
          ? yield* media.publicUrl("avatar-png", row.organizationAvatarKey)
          : null;

        const digits = String(row.reference).padStart(row.referenceDigits ?? 0, "0");
        const formattedReference = row.referencePrefix ? `${row.referencePrefix}-${digits}` : digits;

        const rendered = participantGuestLinkEmail({
          participantName: `${row.firstName} ${row.lastName}`.trim(),
          reference: formattedReference,
          competitionName: row.competitionName,
          organizationName: row.organizationName,
          organizationAvatarUrl,
          guestUrl: `${websiteURL}/e/${row.competitionSlug}/guest/${token}`,
        });

        yield* emailService
          .send({
            to: row.email,
            ...rendered,
            idempotencyKey: `guest-link/${row.id}/${tokenHash.slice(0, 16)}`,
            tags: [
              { name: "category", value: "participant-guest-link" },
              { name: "competition_id", value: row.competitionId },
            ],
          })
          .pipe(Effect.orDie);
      });

      const claimGuestParticipants = Effect.fn("ParticipantsService.claimGuestParticipants")(function* (
        userId: string,
      ) {
        const { user } = model;

        const account = yield* database.firstRow((db) =>
          db
            .select({ email: user.email, name: user.name })
            .from(user)
            .where(and(eq(user.id, userId), eq(user.emailVerified, true))),
        );

        if (!account) {
          return;
        }

        const name = account.name === "" ? {} : splitName(account.name);
        const mine = alias(participants, "mine");

        const alreadyRegistered = exists(
          database.builder
            .select({ id: mine.id })
            .from(mine)
            .where(
              and(eq(mine.competitionId, participants.competitionId), eq(mine.userId, userId), isNull(mine.deletedAt)),
            ),
        );

        yield* database.query((db) =>
          db
            .update(participants)
            .set({
              userId,
              ...name,
              guestTokenHash: null,
            })
            .where(
              and(
                isNull(participants.userId),
                isNull(participants.deletedAt),
                // A row an organizer added in advance is claimed by registering for that event, not by signing in anywhere.
                isNotNull(participants.registeredAt),
                eq(participants.email, account.email.toLowerCase()),
                not(alreadyRegistered),
              ),
            ),
        );
      });

      return ParticipantsService.of({ list, get, create, update, remove, resendGuestLink, claimGuestParticipants });
    }),
  );
}
