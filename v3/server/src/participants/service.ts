import { type SQL, and, asc, desc, eq, exists, inArray, isNotNull, isNull, ne, not, or, sql } from "drizzle-orm";
import { splitName } from "./name.ts";
import { alias } from "drizzle-orm/pg-core";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { User } from "../contract.ts";
import { Db, transaction } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { ClassNotFound } from "../classes/schemas.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import { DivisionNotFound } from "../divisions/schemas.ts";
import { AlreadyRegistered, ParticipantNotFound, ReferenceRequired } from "../live/schemas.ts";
import { PermissionsService } from "../permissions/service.ts";
import { statusAt } from "../topics/availableTopics.ts";
import { loadWindows, statusOf, storedStatus } from "./progress.ts";
import {
  type Participant,
  type ParticipantCreate,
  type ParticipantList,
  type ParticipantListQuery,
  type ParticipantSortKey,
  type ParticipantUpdate,
  ReferenceTaken,
} from "./schemas.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";

const { participants } = model;

// The highest number in the event plus one. Deleted participants count, so their number is never handed to someone
// new. Taken under a for no key update lock on the competition row.
export const nextReference = (competitionId: string) =>
  sql<number>`(select coalesce(max(${participants.reference}), 0) + 1 from ${participants} where ${participants.competitionId} = ${competitionId})`;

// Reads what a person types: case, spaces, the dash and leading zeros don't matter, so SW-0142, sw 142 and 142 are
// all 142 in an SW event. Another prefix, or anything that isn't a number in range, reads as null. The website reads
// the number field the same way.
export function parseReference(prefix: string | null, text: string) {
  let rest = text.replace(/\s/g, "").toUpperCase();

  if (prefix && rest.startsWith(prefix)) {
    rest = rest.slice(prefix.length).replace(/^-/, "");
  }

  if (!/^\d{1,12}$/.test(rest)) {
    return null;
  }

  const reference = Number(rest);

  return reference >= 1 && reference <= 999_999_999 ? reference : null;
}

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
    readonly claimGuestParticipants: (userId: string) => Effect.Effect<void>;
  }
>()("blikka/participants/ParticipantsService") {
  static readonly layer = Layer.effect(
    ParticipantsService,
    Effect.gen(function* () {
      const db = yield* Db;
      const { authorize, selectAccessibleOrganizationIds } = yield* PermissionsService;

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
        created_at: participants.createdAt,
      };

      const withProgress = Effect.fn("ParticipantsService.withProgress")(function* (
        rows: ReadonlyArray<
          Omit<Participant, "submissions" | "topics" | "open_until" | "last_submitted_at" | "status">
        >,
        now: Date,
      ) {
        const loaded = yield* loadWindows(db, rows);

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

      const readable = (caller: User) => {
        const organizationIds = selectAccessibleOrganizationIds(caller, "participants:read");

        const competitions = db
          .select({ id: model.competitions.id })
          .from(model.competitions)
          .where(
            and(inArray(model.competitions.organizationId, organizationIds), isNull(model.competitions.deletedAt)),
          );

        return and(inArray(participants.competitionId, competitions), isNull(participants.deletedAt));
      };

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

        const [competition] = yield* Effect.promise(() =>
          db
            .select({ referencePrefix: model.competitions.referencePrefix })
            .from(model.competitions)
            .where(eq(model.competitions.id, query.competition_id)),
        );

        const text = query.query?.trim() ?? "";
        const reference = parseReference(competition?.referencePrefix ?? null, text);
        const found: SQL[] = [];

        if (query.status) {
          found.push(sql`${status} = ${query.status}`);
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

        const [counts] = yield* Effect.promise(() =>
          db
            .select({
              not_registered: counted(sql`${status} = 'not_registered'`),
              not_started: counted(sql`${status} = 'not_started'`),
              working: counted(sql`${status} = 'working'`),
              finished: counted(sql`${status} = 'finished'`),
              total: found.length > 0 ? counted(and(...found)) : sql<number>`count(*)::int`,
            })
            .from(participants)
            .where(where),
        );

        const sorting = query.sorting ?? "reference";
        const descending = sorting.startsWith("-");
        // SAFETY: ParticipantSorting is a sort key with or without a leading minus.
        const key = (descending ? sorting.slice(1) : sorting) as ParticipantSortKey;
        const byProgress = key !== "reference" && key !== "name";

        // Ascending is the question asked on the day: who is behind, who has gone quiet longest.
        const keys: Record<ParticipantSortKey, SQL> = {
          reference: sql`${participants.reference}`,
          // By last name, then first; a row with neither sorts by its email.
          name: sql`lower(coalesce(nullif(trim(${participants.lastName} || ' ' || ${participants.firstName}), ''), ${participants.email}))`,
          topics: sql`${participants.submissionCount}`,
          last_submitted_at: sql`coalesce(${participants.lastSubmittedAt}, ${participants.registeredAt})`,
        };

        // The number someone reads off a card comes first, above names and emails that contain it. Sorting by progress
        // keeps people who haven't registered at the bottom either way, and ties go by number.
        const order = [
          ...(reference === null ? [] : [sql`${participants.reference} = ${reference} desc`]),
          ...(byProgress ? [sql`${participants.registeredAt} is null`] : []),
          descending ? desc(keys[key]) : asc(keys[key]),
          asc(participants.reference),
        ];

        const page = query.page ?? 1;
        const limit = query.limit ?? 50;

        const rows = yield* Effect.promise(() =>
          db
            .select(columns)
            .from(participants)
            .where(and(where, ...found))
            .orderBy(...order)
            .limit(limit)
            .offset((page - 1) * limit),
        );

        return {
          items: yield* withProgress(rows, now),
          pagination: { total_count: counts!.total, max_page: Math.ceil(counts!.total / limit) },
          statuses: counts!,
        };
      });

      const get = Effect.fn("ParticipantsService.get")(function* (caller: User, id: string) {
        const where = and(readable(caller), eq(participants.id, id));
        const [row] = yield* Effect.promise(() => db.select(columns).from(participants).where(where));

        if (!row) {
          return yield* new ParticipantNotFound();
        }

        const [participant] = yield* withProgress([row], new Date());

        return participant!;
      });

      const writable = Effect.fn("ParticipantsService.writable")(function* (caller: User, id: string) {
        const [row] = yield* Effect.promise(() =>
          db
            .select({ organizationId: model.competitions.organizationId, competitionId: participants.competitionId })
            .from(participants)
            .innerJoin(model.competitions, eq(model.competitions.id, participants.competitionId))
            .where(and(readable(caller), eq(participants.id, id))),
        );

        if (!row) {
          return yield* new ParticipantNotFound();
        }

        yield* authorize(caller, "participants:write", row.organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new ParticipantNotFound())),
        );

        return row;
      });

      // An organizer adds someone before the event, say from a ticket system. They aren't registered until they claim the
      // row (ADR-0011). In an event where people type the number they were given, the organizer gives it too.
      const create = Effect.fn("ParticipantsService.create")(function* (caller: User, input: ParticipantCreate) {
        const [competition] = yield* Effect.promise(() =>
          db
            .select({ organizationId: model.competitions.organizationId })
            .from(model.competitions)
            .where(and(eq(model.competitions.id, input.competition_id), isNull(model.competitions.deletedAt))),
        );

        if (!competition) {
          return yield* new CompetitionNotFound();
        }

        yield* authorize(caller, "participants:write", competition.organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new CompetitionNotFound())),
        );

        const competitionId = input.competition_id;
        const classId = input.class_id ?? null;
        const divisionId = input.division_id ?? null;

        const id = yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            const [locked] = yield* Effect.promise(() =>
              tx
                .select({ referenceMode: model.competitions.referenceMode })
                .from(model.competitions)
                .where(eq(model.competitions.id, competitionId))
                .for("no key update"),
            );

            if (locked!.referenceMode === "typed" && input.reference === undefined) {
              return yield* new ReferenceRequired();
            }

            if (classId) {
              const [found] = yield* Effect.promise(() =>
                tx
                  .select({ id: model.classes.id })
                  .from(model.classes)
                  .where(
                    and(
                      eq(model.classes.id, classId),
                      eq(model.classes.competitionId, competitionId),
                      isNull(model.classes.deletedAt),
                    ),
                  ),
              );

              if (!found) {
                return yield* new ClassNotFound();
              }
            }

            if (divisionId) {
              const [found] = yield* Effect.promise(() =>
                tx
                  .select({ id: model.divisions.id })
                  .from(model.divisions)
                  .where(
                    and(
                      eq(model.divisions.id, divisionId),
                      eq(model.divisions.competitionId, competitionId),
                      isNull(model.divisions.deletedAt),
                    ),
                  ),
              );

              if (!found) {
                return yield* new DivisionNotFound();
              }
            }

            const { reference } = input;

            if (reference !== undefined) {
              const [taken] = yield* Effect.promise(() =>
                tx
                  .select({ id: participants.id })
                  .from(participants)
                  .where(
                    and(
                      eq(participants.competitionId, competitionId),
                      eq(participants.reference, reference),
                      isNull(participants.deletedAt),
                    ),
                  ),
              );

              if (taken) {
                return yield* new ReferenceTaken();
              }
            }

            const [created] = yield* Effect.promise(() =>
              tx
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
                .onConflictDoNothing()
                .returning({ id: participants.id }),
            );

            if (!created) {
              return yield* new AlreadyRegistered();
            }

            return created.id;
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
        const { reference } = patch;

        yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            // The same lock registering takes, so a participant registering at this moment can't be given the same number.
            yield* Effect.promise(() =>
              tx
                .select({ id: model.competitions.id })
                .from(model.competitions)
                .where(eq(model.competitions.id, competitionId))
                .for("no key update"),
            );

            if (reference !== undefined) {
              const [taken] = yield* Effect.promise(() =>
                tx
                  .select({ id: participants.id })
                  .from(participants)
                  .where(
                    and(
                      eq(participants.competitionId, competitionId),
                      eq(participants.reference, reference),
                      isNull(participants.deletedAt),
                      ne(participants.id, id),
                    ),
                  ),
              );

              if (taken) {
                return yield* new ReferenceTaken();
              }
            }

            yield* Effect.promise(() =>
              tx
                .update(participants)
                .set({ reference })
                .where(and(eq(participants.id, id), isNull(participants.deletedAt))),
            );
          }),
        );

        return yield* get(caller, id);
      });

      const remove = Effect.fn("ParticipantsService.remove")(function* (caller: User, id: string) {
        yield* writable(caller, id);

        yield* Effect.promise(() =>
          db
            .update(participants)
            .set({ deletedAt: sql`now()` })
            .where(and(eq(participants.id, id), isNull(participants.deletedAt))),
        );
      });

      const claimGuestParticipants = Effect.fn("ParticipantsService.claimGuestParticipants")(function* (
        userId: string,
      ) {
        const { user } = model;

        const [account] = yield* Effect.promise(() =>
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
          db
            .select({ id: mine.id })
            .from(mine)
            .where(
              and(eq(mine.competitionId, participants.competitionId), eq(mine.userId, userId), isNull(mine.deletedAt)),
            ),
        );

        yield* Effect.promise(() =>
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

      return ParticipantsService.of({ list, get, create, update, remove, claimGuestParticipants });
    }),
  );
}
