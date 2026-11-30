import { sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";

const { judgingRounds: rounds, judgingVoters: voters, participants } = model;

export class RoundEnrollment extends Context.Service<
  RoundEnrollment,
  {
    readonly enrollParticipantsInRound: (roundId: string, competitionId: string) => Effect.Effect<void>;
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
      ) {
        yield* database.query((db) =>
          db.execute(sql`
            insert into ${voters} (round_id, participant_id)
            select ${roundId}::uuid, ${participants.id}
            from ${participants}
            where ${participants.competitionId} = ${competitionId}
              and ${participants.deletedAt} is null
              and ${participants.registeredAt} is not null
            on conflict do nothing
          `),
        );
      });

      const enrollParticipantInOpenRounds = Effect.fn("RoundEnrollment.enrollParticipantInOpenRounds")(function* (
        participantId: string,
        competitionId: string,
      ) {
        yield* database.query((db) =>
          db.execute(sql`
            insert into ${voters} (round_id, participant_id)
            select ${rounds.id}, ${participantId}::uuid
            from ${rounds}
            where ${rounds.competitionId} = ${competitionId}
              and ${rounds.voters} = 'participants'
              and ${rounds.deletedAt} is null
              and ${rounds.opensAt} <= now()
              and (${rounds.closesAt} is null or ${rounds.closesAt} > now())
            on conflict do nothing
          `),
        );
      });

      return RoundEnrollment.of({ enrollParticipantsInRound, enrollParticipantInOpenRounds });
    }),
  );
}
