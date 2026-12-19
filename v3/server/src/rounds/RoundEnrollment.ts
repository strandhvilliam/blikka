import { sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import type { RoundSplitBy } from "./schemas.ts";

const { ballots, classes, divisions, participants, rounds, topics } = model;

export class RoundEnrollment extends Context.Service<
  RoundEnrollment,
  {
    readonly enrollParticipantsInRound: (
      roundId: string,
      competitionId: string,
      splitBy: RoundSplitBy,
    ) => Effect.Effect<void>;
    readonly enrollParticipantInOpenRounds: (participantId: string, competitionId: string) => Effect.Effect<void>;
  }
>()("blikka/rounds/RoundEnrollment") {
  static readonly layer = Layer.effect(
    RoundEnrollment,
    Effect.gen(function* () {
      const database = yield* Db;

      const enrollParticipantsInRound = Effect.fn("RoundEnrollment.enrollParticipantsInRound")(function* (
        roundId: string,
        competitionId: string,
        splitBy: RoundSplitBy,
      ) {
        if (splitBy === "none") {
          yield* database.query((db) =>
            db.execute(sql`
              insert into ${ballots} (round_id, participant_id)
              select ${roundId}::uuid, ${participants.id}
              from ${participants}
              where ${participants.competitionId} = ${competitionId}
                and ${participants.deletedAt} is null
                and ${participants.registeredAt} is not null
              on conflict do nothing
            `),
          );

          return;
        }

        if (splitBy === "topic") {
          yield* database.query((db) =>
            db.execute(sql`
              insert into ${ballots} (round_id, participant_id, topic_id)
              select ${roundId}::uuid, ${participants.id}, ${topics.id}
              from ${participants}
              cross join ${topics}
              where ${participants.competitionId} = ${competitionId}
                and ${participants.deletedAt} is null
                and ${participants.registeredAt} is not null
                and ${topics.competitionId} = ${competitionId}
                and ${topics.deletedAt} is null
              on conflict do nothing
            `),
          );

          return;
        }

        if (splitBy === "class") {
          yield* database.query((db) =>
            db.execute(sql`
              insert into ${ballots} (round_id, participant_id, class_id)
              select ${roundId}::uuid, ${participants.id}, ${classes.id}
              from ${participants}
              cross join ${classes}
              where ${participants.competitionId} = ${competitionId}
                and ${participants.deletedAt} is null
                and ${participants.registeredAt} is not null
                and ${classes.competitionId} = ${competitionId}
                and ${classes.deletedAt} is null
              on conflict do nothing
            `),
          );

          return;
        }

        yield* database.query((db) =>
          db.execute(sql`
            insert into ${ballots} (round_id, participant_id, division_id)
            select ${roundId}::uuid, ${participants.id}, ${divisions.id}
            from ${participants}
            cross join ${divisions}
            where ${participants.competitionId} = ${competitionId}
              and ${participants.deletedAt} is null
              and ${participants.registeredAt} is not null
              and ${divisions.competitionId} = ${competitionId}
              and ${divisions.deletedAt} is null
            on conflict do nothing
          `),
        );
      });

      const enrollParticipantInOpenRounds = Effect.fn("RoundEnrollment.enrollParticipantInOpenRounds")(function* (
        participantId: string,
        competitionId: string,
      ) {
        const openFilter = sql`
          ${rounds.competitionId} = ${competitionId}
          and ${rounds.voters} = 'participants'
          and ${rounds.deletedAt} is null
          and ${rounds.opensAt} <= now()
          and (${rounds.closesAt} is null or ${rounds.closesAt} > now())
        `;

        yield* database.query((db) =>
          db.execute(sql`
            insert into ${ballots} (round_id, participant_id)
            select ${rounds.id}, ${participantId}::uuid
            from ${rounds}
            where ${openFilter} and ${rounds.splitBy} = 'none'
            on conflict do nothing
          `),
        );

        yield* database.query((db) =>
          db.execute(sql`
            insert into ${ballots} (round_id, participant_id, topic_id)
            select ${rounds.id}, ${participantId}::uuid, ${topics.id}
            from ${rounds}
            inner join ${topics} on ${topics.competitionId} = ${rounds.competitionId} and ${topics.deletedAt} is null
            where ${openFilter} and ${rounds.splitBy} = 'topic'
            on conflict do nothing
          `),
        );

        yield* database.query((db) =>
          db.execute(sql`
            insert into ${ballots} (round_id, participant_id, class_id)
            select ${rounds.id}, ${participantId}::uuid, ${classes.id}
            from ${rounds}
            inner join ${classes} on ${classes.competitionId} = ${rounds.competitionId} and ${classes.deletedAt} is null
            where ${openFilter} and ${rounds.splitBy} = 'class'
            on conflict do nothing
          `),
        );

        yield* database.query((db) =>
          db.execute(sql`
            insert into ${ballots} (round_id, participant_id, division_id)
            select ${rounds.id}, ${participantId}::uuid, ${divisions.id}
            from ${rounds}
            inner join ${divisions} on ${divisions.competitionId} = ${rounds.competitionId} and ${divisions.deletedAt} is null
            where ${openFilter} and ${rounds.splitBy} = 'division'
            on conflict do nothing
          `),
        );
      });

      return RoundEnrollment.of({ enrollParticipantsInRound, enrollParticipantInOpenRounds });
    }),
  );
}
