import { and, eq, inArray, isNull } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { dbQuery, withDb } from "../kit/db.ts";
import { PermissionsService } from "../permissions/service.ts";
import type { Submission } from "./schemas.ts";

const { submissions, participants } = model;

export class SubmissionsService extends Context.Service<
  SubmissionsService,
  {
    readonly list: (caller: User, participantId?: string) => Effect.Effect<ReadonlyArray<Submission>>;
  }
>()("blikka/submissions/SubmissionsService") {
  static readonly layer = Layer.effect(
    SubmissionsService,
    Effect.gen(function* () {
      const db = yield* Db;
      const { selectAccessibleCompetitionIds } = yield* PermissionsService;

      const list = Effect.fn("SubmissionsService.list")(function* (caller: User, participantId?: string) {
        const filters = [
          inArray(participants.competitionId, selectAccessibleCompetitionIds(caller, "submissions:read")),
          isNull(participants.deletedAt),
        ];

        if (participantId) {
          filters.push(eq(submissions.participantId, participantId));
        }

        return yield* withDb(
          db,
          dbQuery((d) =>
            d
              .select({
                id: submissions.id,
                participant_id: submissions.participantId,
                topic_id: submissions.topicId,
                created_at: submissions.createdAt,
                updated_at: submissions.updatedAt,
              })
              .from(submissions)
              .innerJoin(participants, eq(participants.id, submissions.participantId))
              .where(and(...filters))
              .orderBy(submissions.id),
          ),
        );
      });

      return SubmissionsService.of({ list });
    }),
  );
}
