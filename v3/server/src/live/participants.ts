import { and, count, desc, eq, isNotNull, isNull, notExists, or, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { type LiveCaller, GUEST_TOKEN_PREFIX } from "../auth/LiveSession.ts";
import { hashToken, newToken } from "../auth/tokens.ts";
import { ClassNotFound } from "../classes/schemas.ts";
import { hasLiveClass, hasLiveDivision, lockPublishedCompetition } from "../competitions/repository.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { DivisionNotFound } from "../divisions/schemas.ts";
import { dbQuery, dbQueryUnique, firstRow, firstRowOrFail, paginate, transact } from "../kit/db.ts";
import type { PageParams } from "../kit/schemas.ts";
import { splitName } from "../participants/name.ts";
import {
  findAddedByEmail,
  hasParticipantSubmissions,
  nextReference,
  ownedParticipantsFilter,
} from "../participants/repository.ts";
import { ReferenceTaken } from "../participants/schemas.ts";
import { enrollParticipantInOpenRounds } from "../rounds/enrollment.ts";
import {
  AlreadyRegistered,
  ClassRequired,
  DivisionRequired,
  EntryLocked,
  GuestDetailsRequired,
  type LiveParticipant,
  ParticipantNotFound,
  ReferenceRequired,
  RegistrationClosed,
  RegistrationMismatch,
} from "./schemas.ts";

const { participants } = model;

class SignedInParticipantRace extends Schema.TaggedError<SignedInParticipantRace>()("SignedInParticipantRace", {}) {}

export const liveColumns = {
  id: participants.id,
  competition_id: participants.competitionId,
  first_name: participants.firstName,
  last_name: participants.lastName,
  email: participants.email,
  class_id: participants.classId,
  division_id: participants.divisionId,
  reference: participants.reference,
  created_at: participants.createdAt,
  updated_at: participants.updatedAt,
  signed_in: sql<boolean>`${participants.userId} is not null`,
  added_in_advance: sql<boolean>`${participants.source} = 'organizer'`,
};

export type RegistrationDetails = {
  first_name?: string | undefined;
  last_name?: string | undefined;
  email?: string | undefined;
  class_id?: string | undefined;
  division_id?: string | undefined;
  reference?: number | undefined;
};

export type EntryChanges = {
  first_name?: string | undefined;
  last_name?: string | undefined;
  email?: string | undefined;
  class_id?: string | undefined;
  division_id?: string | undefined;
};

const lockOpenCompetition = (competitionId: string) =>
  lockPublishedCompetition(competitionId, () => new RegistrationClosed());

// The number a new participant gets: the next one, or in a typed event the one the participant was given, if no live
// participant has it. In an assigned event someone entering again with the email of a removed entry gets its number
// back, if nobody has taken it since. Runs under lockOpenCompetition.
const referenceFor = (
  competitionId: string,
  mode: "assigned" | "typed",
  reference: number | undefined,
  email: string,
) =>
  Effect.gen(function* () {
    const db = yield* Db;

    if (mode === "assigned") {
      const live = alias(participants, "live");

      const previous = db
        .select({ reference: participants.reference })
        .from(participants)
        .where(
          and(
            eq(participants.competitionId, competitionId),
            eq(participants.email, email.toLowerCase()),
            isNotNull(participants.deletedAt),
            notExists(
              db
                .select({ id: live.id })
                .from(live)
                .where(
                  and(
                    eq(live.competitionId, competitionId),
                    eq(live.reference, participants.reference),
                    isNull(live.deletedAt),
                  ),
                ),
            ),
          ),
        )
        .orderBy(desc(participants.deletedAt))
        .limit(1);

      return sql<number>`coalesce((${previous}), ${nextReference(competitionId)})`;
    }

    if (reference === undefined) {
      return yield* new ReferenceRequired();
    }

    const taken = yield* firstRow((d) =>
      d
        .select({ registeredAt: participants.registeredAt })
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
      // A number an organizer gave someone in advance is only theirs to claim, with their email.
      return yield* taken.registeredAt ? new ReferenceTaken() : new RegistrationMismatch();
    }

    return reference;
  });

const pick = <R, N>(live: Array<string>, id: string | undefined, required: R, notFound: N) =>
  Effect.gen(function* () {
    if (live.length === 0) {
      return null;
    }

    if (!id) {
      return yield* Effect.fail(required);
    }

    if (!live.includes(id)) {
      return yield* Effect.fail(notFound);
    }

    return id;
  });

const pickGroups = (competitionId: string, details: RegistrationDetails) =>
  Effect.gen(function* () {
    const { classes, divisions } = model;

    // Classes and divisions in one query, as this runs under the registration lock.
    const live = yield* dbQuery((d) =>
      d
        .select({ id: classes.id, kind: sql<"class" | "division">`'class'` })
        .from(classes)
        .where(and(eq(classes.competitionId, competitionId), isNull(classes.deletedAt)))
        .unionAll(
          d
            .select({ id: divisions.id, kind: sql<"class" | "division">`'division'` })
            .from(divisions)
            .where(and(eq(divisions.competitionId, competitionId), isNull(divisions.deletedAt))),
        ),
    );

    const idsOf = (kind: "class" | "division") => live.filter((row) => row.kind === kind).map((row) => row.id);

    const classId = yield* pick(idsOf("class"), details.class_id, new ClassRequired(), new ClassNotFound());

    const divisionId = yield* pick(
      idsOf("division"),
      details.division_id,
      new DivisionRequired(),
      new DivisionNotFound(),
    );

    return { classId, divisionId };
  });

// Registering with a row added in advance: the organizer's name, number, class and division stay, and the participant
// only picks a class or division the organizer left open.
const claimAdded = (
  competitionId: string,
  added: { id: string; classId: string | null; divisionId: string | null },
  details: RegistrationDetails,
  owner: { userId: string } | { guestTokenHash: string },
) =>
  Effect.gen(function* () {
    const groups = yield* pickGroups(competitionId, {
      ...details,
      class_id: added.classId ?? details.class_id,
      division_id: added.divisionId ?? details.division_id,
    });

    const [claimed] = yield* dbQuery((d) =>
      d
        .update(participants)
        .set({ ...groups, ...owner, registeredAt: sql`now()`, termsAcceptedAt: sql`now()` })
        .where(eq(participants.id, added.id))
        .returning(liveColumns),
    );

    yield* enrollParticipantInOpenRounds(claimed!.id, competitionId);

    return claimed!;
  });

export const registerGuestParticipant = Effect.fn("live.registerGuest")(function* (
  competitionId: string,
  details: RegistrationDetails,
) {
  const { first_name: firstName, last_name: lastName, email } = details;

  if (!email) {
    return yield* new GuestDetailsRequired();
  }

  const token = newToken(GUEST_TOKEN_PREFIX);
  const guestTokenHash = yield* Effect.promise(() => hashToken(token));

  return yield* transact(
    Effect.gen(function* () {
      const { referenceMode } = yield* lockOpenCompetition(competitionId);
      const added = yield* findAddedByEmail(competitionId, email);

      // A guest proves an added row is theirs with its number and email together; an email alone can be guessed.
      if (added) {
        if (details.reference === undefined) {
          return yield* new ReferenceRequired();
        }

        if (details.reference !== added.reference) {
          return yield* new RegistrationMismatch();
        }

        const participant = yield* claimAdded(competitionId, added, details, { guestTokenHash });

        return { participant, guest_token: token };
      }

      // The number first: someone claiming an added row with the wrong email sends no name, and should hear that
      // the email and number don't match.
      const reference = yield* referenceFor(competitionId, referenceMode, details.reference, email);

      if (!firstName || !lastName) {
        return yield* new GuestDetailsRequired();
      }

      const groups = yield* pickGroups(competitionId, details);

      const [created] = yield* dbQueryUnique(
        (d) =>
          d
            .insert(participants)
            .values({
              competitionId,
              ...groups,
              firstName,
              lastName,
              email: email.toLowerCase(),
              guestTokenHash,
              reference,
              registeredAt: sql`now()`,
              termsAcceptedAt: sql`now()`,
            })
            .returning(liveColumns),
        {
          participants_competition_id_email_unique: () => new AlreadyRegistered(),
          participants_competition_id_reference_unique: () => new ReferenceTaken(),
        },
      );

      yield* enrollParticipantInOpenRounds(created!.id, competitionId);

      return { participant: created!, guest_token: token };
    }),
  );
});

export const registerSignedInParticipant = Effect.fn("live.registerSignedIn")(function* (
  user: User,
  competitionId: string,
  details: RegistrationDetails,
  claimGuests: (userId: string) => Effect.Effect<void>,
) {
  yield* claimGuests(user.id);

  // Read before the transaction: its lock holds up every other registration to the event.
  const verified = yield* firstRow((d) =>
    d
      .select({ id: model.user.id })
      .from(model.user)
      .where(and(eq(model.user.id, user.id), eq(model.user.emailVerified, true))),
  );

  const findOwn = firstRow((d) =>
    d
      .select(liveColumns)
      .from(participants)
      .where(
        and(
          eq(participants.competitionId, competitionId),
          eq(participants.userId, user.id),
          isNull(participants.deletedAt),
        ),
      ),
  );

  return yield* transact(
    Effect.gen(function* () {
      const { referenceMode } = yield* lockOpenCompetition(competitionId);

      const mine: Array<SQL> = [eq(participants.userId, user.id)];

      // A verified email is proof enough to take the row an organizer added for it, whatever number was typed.
      if (verified) {
        mine.push(and(eq(participants.email, user.email.toLowerCase()), isNull(participants.registeredAt))!);
      }

      // Their own participant and the row added for them, in one query.
      const rows = yield* dbQuery((d) =>
        d
          .select({ ...liveColumns, registered_at: participants.registeredAt })
          .from(participants)
          .where(and(eq(participants.competitionId, competitionId), isNull(participants.deletedAt), or(...mine))),
      );

      const existing = rows.find((row) => row.registered_at !== null);

      if (existing) {
        const { registered_at: _, ...participant } = existing;

        return { participant, guest_token: null };
      }

      const added = rows.find((row) => row.registered_at === null);

      if (added) {
        const participant = yield* claimAdded(
          competitionId,
          { id: added.id, classId: added.class_id, divisionId: added.division_id },
          details,
          { userId: user.id },
        );

        return { participant, guest_token: null };
      }

      const groups = yield* pickGroups(competitionId, details);
      const reference = yield* referenceFor(competitionId, referenceMode, details.reference, user.email);

      const [created] = yield* dbQueryUnique(
        (d) =>
          d
            .insert(participants)
            .values({
              competitionId,
              ...groups,
              userId: user.id,
              // An account without a name, as an email-code one starts, gives the name typed in the entry flow.
              ...(user.name
                ? splitName(user.name)
                : details.first_name && details.last_name
                  ? { firstName: details.first_name, lastName: details.last_name }
                  : { firstName: user.email, lastName: "" }),
              email: user.email.toLowerCase(),
              reference,
              registeredAt: sql`now()`,
              termsAcceptedAt: sql`now()`,
            })
            .returning(liveColumns),
        {
          participants_competition_id_user_id_unique: () => new SignedInParticipantRace(),
          participants_competition_id_email_unique: () => new AlreadyRegistered(),
          participants_competition_id_reference_unique: () => new ReferenceTaken(),
        },
      );

      yield* enrollParticipantInOpenRounds(created!.id, competitionId);

      return { participant: created!, guest_token: null };
    }),
  ).pipe(
    Effect.catchTag("SignedInParticipantRace", () =>
      Effect.gen(function* () {
        const raced = yield* findOwn;

        if (!raced) {
          return yield* new AlreadyRegistered();
        }

        return { participant: raced, guest_token: null };
      }),
    ),
  );
});

const ownedScope = Effect.fn("live.ownedScope")(function* (caller: LiveCaller["Service"]) {
  const filter = yield* ownedParticipantsFilter(caller);

  return filter ?? sql`false`;
});

export const listOwnParticipants = Effect.fn("live.listOwn")(function* (
  caller: LiveCaller["Service"],
  query?: { readonly competition_id?: string } & PageParams,
) {
  const filters = [yield* ownedScope(caller)];

  if (query?.competition_id) {
    filters.push(eq(participants.competitionId, query.competition_id));
  }

  const where = and(...filters);

  return yield* paginate(query, {
    count: (d) => d.select({ count: count() }).from(participants).where(where),
    items: (d, { limit, offset }) =>
      d.select(liveColumns).from(participants).where(where).orderBy(participants.id).limit(limit).offset(offset),
  });
});

export const getOwnParticipant = Effect.fn("live.requireParticipantOwner")(function* (
  caller: LiveCaller["Service"],
  id: string,
): Effect.fn.Return<LiveParticipant, ParticipantNotFound, Db> {
  const scope = yield* ownedScope(caller);

  return yield* firstRowOrFail(
    (d) =>
      d
        .select(liveColumns)
        .from(participants)
        .where(and(scope, eq(participants.id, id))),
    () => new ParticipantNotFound(),
  );
});

// A participant fixing their own registration until the event closes. The number is the crew's to change, the
// email an account's or an organizer's, and the class picks the topics, so it's fixed once a photo is in.
export const updateOwnParticipant = Effect.fn("live.update")(function* (
  caller: LiveCaller["Service"],
  id: string,
  changes: EntryChanges,
) {
  const { competition_id: competitionId } = yield* getOwnParticipant(caller, id);

  return yield* transact(
    Effect.gen(function* () {
      // The lock registering takes, so nobody registers with the new email at the same moment.
      yield* lockOpenCompetition(competitionId);

      // For update: submit locks this row for share before checking the class, so no upload lands between the
      // check and the change.
      const row = yield* firstRowOrFail(
        (d) =>
          d
            .select(liveColumns)
            .from(participants)
            .where(and(eq(participants.id, id), isNull(participants.deletedAt)))
            .for("update"),
        () => new ParticipantNotFound(),
      );

      const email = changes.email?.toLowerCase();
      const newEmail = email !== undefined && email !== row.email ? email : undefined;
      const newClass = changes.class_id !== row.class_id ? changes.class_id : undefined;
      const newDivision = changes.division_id !== row.division_id ? changes.division_id : undefined;

      // shortcut: a row added in advance keeps its class and division even when the participant picked them
      // while registering, as nothing records who set them; add a column for that if people need to change them.
      if (newEmail !== undefined) {
        if (row.signed_in || row.added_in_advance) {
          return yield* new EntryLocked({ reason: row.signed_in ? "signed_in" : "added_in_advance" });
        }

        const taken = yield* firstRow((d) =>
          d
            .select({ id: participants.id })
            .from(participants)
            .where(
              and(
                eq(participants.competitionId, competitionId),
                eq(participants.email, newEmail),
                isNull(participants.deletedAt),
              ),
            ),
        );

        if (taken) {
          return yield* new AlreadyRegistered();
        }
      }

      if (newClass !== undefined) {
        if (row.added_in_advance || (yield* hasParticipantSubmissions(id))) {
          return yield* new EntryLocked({ reason: row.added_in_advance ? "added_in_advance" : "has_submissions" });
        }

        if (!(yield* hasLiveClass(competitionId, newClass))) {
          return yield* new ClassNotFound();
        }
      }

      if (newDivision !== undefined) {
        if (row.added_in_advance) {
          return yield* new EntryLocked({ reason: "added_in_advance" });
        }

        if (!(yield* hasLiveDivision(competitionId, newDivision))) {
          return yield* new DivisionNotFound();
        }
      }

      if (
        changes.first_name === undefined &&
        changes.last_name === undefined &&
        !newEmail &&
        !newClass &&
        !newDivision
      ) {
        return row;
      }

      // Without a photo in, the saved progress still has its defaults, so a new class leaves nothing to redo.
      return yield* firstRowOrFail(
        (d) =>
          d
            .update(participants)
            .set({
              firstName: changes.first_name,
              lastName: changes.last_name,
              email: newEmail,
              classId: newClass,
              divisionId: newDivision,
            })
            .where(eq(participants.id, id))
            .returning(liveColumns),
        () => new ParticipantNotFound(),
      );
    }),
  );
});

// A participant starting over removes their own entry, so they can enter again from the beginning. Only before
// their first upload, as the photos belong to the entry, and never a row an organizer added, which is theirs.
export const removeOwnParticipant = Effect.fn("live.remove")(function* (caller: LiveCaller["Service"], id: string) {
  const { competition_id: competitionId } = yield* getOwnParticipant(caller, id);

  yield* transact(
    Effect.gen(function* () {
      yield* lockOpenCompetition(competitionId);

      // For update: submit locks this row for share before it inserts, so no upload lands between the check and
      // the removal, and one that waited finds the entry gone.
      const row = yield* firstRowOrFail(
        (d) =>
          d
            .select(liveColumns)
            .from(participants)
            .where(and(eq(participants.id, id), isNull(participants.deletedAt)))
            .for("update"),
        () => new ParticipantNotFound(),
      );

      if (row.added_in_advance || (yield* hasParticipantSubmissions(id))) {
        return yield* new EntryLocked({ reason: row.added_in_advance ? "added_in_advance" : "has_submissions" });
      }

      yield* dbQuery((d) =>
        d
          .update(participants)
          .set({ deletedAt: sql`now()` })
          .where(eq(participants.id, id)),
      );
    }),
  );
});
