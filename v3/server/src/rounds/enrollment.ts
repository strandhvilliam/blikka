import { sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as model from "../db/model.ts";
import { dbQuery } from "../kit/db.ts";

const { judgingRounds: rounds, judgingVoters: voters, participants } = model;

export const enrollParticipantsInRound = Effect.fn("rounds.enrollParticipantsInRound")(function* (
  roundId: string,
  competitionId: string,
) {
  yield* dbQuery((db) =>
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

export const enrollParticipantInOpenRounds = Effect.fn("rounds.enrollParticipantInOpenRounds")(function* (
  participantId: string,
  competitionId: string,
) {
  yield* dbQuery((db) =>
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
