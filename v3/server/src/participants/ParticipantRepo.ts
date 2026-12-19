import { and, eq, inArray, isNull, ne, or, type SQL, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { hashTokenEffect } from "../auth/tokens.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";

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

export const ownedParticipantsFilter = Effect.fn("ParticipantRepo.ownedParticipantsFilter")(function* (caller: {
  user: User | null;
  guestTokens: ReadonlyArray<string>;
}) {
  const owners: Array<SQL> = [];

  if (caller.user) {
    owners.push(eq(participants.userId, caller.user.id));
  }

  if (caller.guestTokens.length > 0) {
    const tokenHashes = yield* Effect.forEach(caller.guestTokens, hashTokenEffect, { concurrency: 10 });
    owners.push(inArray(participants.guestTokenHash, tokenHashes));
  }

  if (owners.length === 0) {
    return null;
  }

  return and(isNull(participants.deletedAt), or(...owners));
});

export type AddedParticipant = {
  readonly id: string;
  readonly reference: number;
  readonly classId: string | null;
  readonly divisionId: string | null;
};

export class ParticipantRepo extends Context.Service<
  ParticipantRepo,
  {
    readonly isReferenceTaken: (competitionId: string, reference: number, excludeId?: string) => Effect.Effect<boolean>;
    readonly findAddedByEmail: (competitionId: string, email: string) => Effect.Effect<AddedParticipant | undefined>;
    readonly hasParticipantSubmissions: (participantId: string) => Effect.Effect<boolean>;
  }
>()("blikka/participants/ParticipantRepo") {
  static readonly layer = Layer.effect(
    ParticipantRepo,
    Effect.gen(function* () {
      const database = yield* Db;

      const isReferenceTaken = Effect.fn("ParticipantRepo.isReferenceTaken")(function* (
        competitionId: string,
        reference: number,
        excludeId?: string,
      ) {
        const row = yield* database.firstRow((db) =>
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
        );

        return Boolean(row);
      });

      const findAddedByEmail = Effect.fn("ParticipantRepo.findAddedByEmail")(function* (
        competitionId: string,
        email: string,
      ) {
        return yield* database.firstRow((db) =>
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
      });

      const hasParticipantSubmissions = Effect.fn("ParticipantRepo.hasParticipantSubmissions")(function* (
        participantId: string,
      ) {
        const row = yield* database.firstRow((db) =>
          db
            .select({ id: model.submissions.id })
            .from(model.submissions)
            .where(eq(model.submissions.participantId, participantId))
            .limit(1),
        );

        return Boolean(row);
      });

      return ParticipantRepo.of({ isReferenceTaken, findAddedByEmail, hasParticipantSubmissions });
    }),
  );
}
