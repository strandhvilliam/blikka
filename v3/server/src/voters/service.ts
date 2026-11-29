import { and, count, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { JUROR_TOKEN_PREFIX } from "../auth/BallotSession.ts";
import { hashToken, newToken } from "../auth/tokens.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { dbQuery, firstRowOrFail, paginate, withDb } from "../kit/db.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import type { RoundNotFound } from "../rounds/schemas.ts";
import { RoundsService } from "../rounds/service.ts";
import {
  NotJuryRound,
  type Voter,
  VoterAlreadyInvited,
  type VoterCreate,
  VoterNotFound,
  type VoterWithToken,
} from "./schemas.ts";

const { judgingRounds: rounds, judgingVoters: voters, judgingVotes: votes } = model;

const voterParticipant = alias(model.participants, "voter_participant");

export class VotersService extends Context.Service<
  VotersService,
  {
    readonly list: (
      caller: User,
      query?: { readonly round_id?: string } & PageParams,
    ) => Effect.Effect<Paginated<Voter>>;
    readonly get: (caller: User, id: string) => Effect.Effect<Voter, VoterNotFound>;
    readonly invite: (
      caller: User,
      input: VoterCreate,
    ) => Effect.Effect<VoterWithToken, PermissionDenied | RoundNotFound | NotJuryRound | VoterAlreadyInvited>;
    readonly renewToken: (caller: User, id: string) => Effect.Effect<VoterWithToken, PermissionDenied | VoterNotFound>;
    readonly revoke: (caller: User, id: string) => Effect.Effect<void, PermissionDenied | VoterNotFound>;
  }
>()("blikka/voters/VotersService") {
  static readonly layer = Layer.effect(
    VotersService,
    Effect.gen(function* () {
      const db = yield* Db;
      const { selectAccessibleCompetitionIds } = yield* PermissionsService;
      const roundsService = yield* RoundsService;

      const columns = {
        id: voters.id,
        round_id: voters.roundId,
        participant_id: voters.participantId,
        name: sql<string>`coalesce(${voters.name}, trim(${voterParticipant.firstName} || ' ' || ${voterParticipant.lastName}))`,
        email: sql<string>`coalesce(${voters.email}, ${voterParticipant.email})`,
        votes: db.$count(votes, eq(votes.voterId, voters.id)),
        submitted_at: voters.submittedAt,
        created_at: voters.createdAt,
      };

      const readable = (caller: User) =>
        and(
          inArray(rounds.competitionId, selectAccessibleCompetitionIds(caller, "judging:read")),
          isNull(rounds.deletedAt),
          isNull(voters.revokedAt),
          or(isNull(voters.participantId), isNull(voterParticipant.deletedAt)),
        );

      const list = Effect.fn("VotersService.list")(function* (
        caller: User,
        query?: { readonly round_id?: string } & PageParams,
      ) {
        const filters = [readable(caller)];

        if (query?.round_id) {
          filters.push(eq(voters.roundId, query.round_id));
        }

        const where = and(...filters);

        return yield* withDb(
          db,
          paginate(query, {
            count: (d) =>
              d
                .select({ count: count() })
                .from(voters)
                .innerJoin(rounds, eq(rounds.id, voters.roundId))
                .leftJoin(voterParticipant, eq(voterParticipant.id, voters.participantId))
                .where(where),
            items: (d, { limit, offset }) =>
              d
                .select(columns)
                .from(voters)
                .innerJoin(rounds, eq(rounds.id, voters.roundId))
                .leftJoin(voterParticipant, eq(voterParticipant.id, voters.participantId))
                .where(where)
                .orderBy(voters.roundId, voters.id)
                .limit(limit)
                .offset(offset),
          }),
        );
      });

      const get = Effect.fn("VotersService.get")(function* (caller: User, id: string) {
        return yield* withDb(
          db,
          firstRowOrFail(
            (d) =>
              d
                .select(columns)
                .from(voters)
                .innerJoin(rounds, eq(rounds.id, voters.roundId))
                .leftJoin(voterParticipant, eq(voterParticipant.id, voters.participantId))
                .where(and(readable(caller), eq(voters.id, id))),
            () => new VoterNotFound(),
          ),
        );
      });

      const writableJuror = Effect.fn("VotersService.writableJuror")(function* (caller: User, id: string) {
        const voter = yield* withDb(
          db,
          firstRowOrFail(
            (d) =>
              d
                .select({ id: voters.id, roundId: voters.roundId, participantId: voters.participantId })
                .from(voters)
                .innerJoin(rounds, eq(rounds.id, voters.roundId))
                .leftJoin(voterParticipant, eq(voterParticipant.id, voters.participantId))
                .where(and(readable(caller), eq(voters.id, id))),
            () => new VoterNotFound(),
          ),
        );

        yield* roundsService
          .writable(caller, voter.roundId)
          .pipe(Effect.catchTag("RoundNotFound", () => Effect.fail(new VoterNotFound())));

        if (voter.participantId) {
          return yield* new VoterNotFound();
        }

        return voter;
      });

      const invite = Effect.fn("VotersService.invite")(function* (caller: User, input: VoterCreate) {
        const round = yield* roundsService.writable(caller, input.round_id);

        if (round.voters !== "jury") {
          return yield* new NotJuryRound();
        }

        const token = newToken(JUROR_TOKEN_PREFIX);
        const tokenHash = yield* Effect.promise(() => hashToken(token));

        const created = yield* withDb(
          db,
          firstRowOrFail(
            (d) =>
              d
                .insert(voters)
                .values({ roundId: round.id, name: input.name, email: input.email.toLowerCase(), tokenHash })
                .onConflictDoNothing()
                .returning({ id: voters.id }),
            () => new VoterAlreadyInvited(),
          ),
        );

        return { voter: yield* get(caller, created.id).pipe(Effect.orDie), token };
      });

      const renewToken = Effect.fn("VotersService.renewToken")(function* (caller: User, id: string) {
        yield* writableJuror(caller, id);

        const token = newToken(JUROR_TOKEN_PREFIX);
        const tokenHash = yield* Effect.promise(() => hashToken(token));

        yield* withDb(
          db,
          dbQuery((d) =>
            d
              .update(voters)
              .set({ tokenHash })
              .where(and(eq(voters.id, id), isNull(voters.revokedAt))),
          ),
        );

        return { voter: yield* get(caller, id), token };
      });

      const revoke = Effect.fn("VotersService.revoke")(function* (caller: User, id: string) {
        yield* writableJuror(caller, id);
        yield* withDb(
          db,
          dbQuery((d) =>
            d
              .update(voters)
              .set({ revokedAt: sql`now()`, tokenHash: null })
              .where(and(eq(voters.id, id), isNull(voters.revokedAt))),
          ),
        );
      });

      return VotersService.of({ list, get, invite, renewToken, revoke });
    }),
  );
}
