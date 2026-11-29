import { and, eq, isNull, ne, or, type SQL, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { hashToken } from "../auth/tokens.ts";
import type { User } from "../contract.ts";
import * as model from "../db/model.ts";
import { firstRow } from "../kit/db.ts";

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

export const ownedParticipantsFilter = Effect.fn("participants.ownedParticipantsFilter")(function* (caller: {
  user: User | null;
  guestToken: string | null;
}) {
  const owners: Array<SQL> = [];

  if (caller.user) {
    owners.push(eq(participants.userId, caller.user.id));
  }

  const { guestToken } = caller;

  if (guestToken) {
    const tokenHash = yield* Effect.promise(() => hashToken(guestToken));
    owners.push(eq(participants.guestTokenHash, tokenHash));
  }

  if (owners.length === 0) {
    return null;
  }

  return and(isNull(participants.deletedAt), or(...owners));
});

export const isReferenceTaken = (competitionId: string, reference: number, excludeId?: string) =>
  Effect.map(
    firstRow((db) =>
      db
        .select({ id: participants.id })
        .from(participants)
        .where(
          and(
            eq(participants.competitionId, competitionId),
            eq(participants.reference, reference),
            isNull(participants.deletedAt),
            excludeId ? ne(participants.id, excludeId) : undefined,
          ),
        ),
    ),
    Boolean,
  );

export const findAddedByEmail = (competitionId: string, email: string) =>
  firstRow((db) =>
    db
      .select({
        id: participants.id,
        reference: participants.reference,
        classId: participants.classId,
        divisionId: participants.divisionId,
      })
      .from(participants)
      .where(
        and(
          eq(participants.competitionId, competitionId),
          eq(participants.email, email.toLowerCase()),
          isNull(participants.registeredAt),
          isNull(participants.deletedAt),
        ),
      ),
  );

export const hasParticipantSubmissions = (participantId: string) =>
  Effect.map(
    firstRow((db) =>
      db
        .select({ id: model.submissions.id })
        .from(model.submissions)
        .where(eq(model.submissions.participantId, participantId))
        .limit(1),
    ),
    Boolean,
  );
