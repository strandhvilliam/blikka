import { and, count, eq, inArray, isNull } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import type { Paginated } from "../kit/schemas.ts";
import { PermissionsService } from "../permissions/service.ts";
import { SubmissionNotFound, type Submission, type SubmissionListQuery } from "./schemas.ts";

const { submissions, participants } = model;

const columns = {
  id: submissions.id,
  participant_id: submissions.participantId,
  topic_id: submissions.topicId,
  created_at: submissions.createdAt,
  updated_at: submissions.updatedAt,
};

export class SubmissionsService extends Context.Service<
  SubmissionsService,
  {
    readonly list: (caller: User, query?: SubmissionListQuery) => Effect.Effect<Paginated<Submission>>;
    readonly get: (caller: User, id: string) => Effect.Effect<Submission, SubmissionNotFound>;
  }
>()("blikka/submissions/SubmissionsService") {
  static readonly layer = Layer.effect(
    SubmissionsService,
    Effect.gen(function* () {
      const database = yield* Db;
      const { selectAccessibleCompetitionIds } = yield* PermissionsService;

      const readable = (caller: User) =>
        and(
          inArray(participants.competitionId, selectAccessibleCompetitionIds(caller, "submissions:read")),
          isNull(participants.deletedAt),
        );

      const list = Effect.fn("SubmissionsService.list")(function* (caller: User, query: SubmissionListQuery = {}) {
        const filters = [readable(caller)];

        if (query.competition_id) {
          filters.push(eq(participants.competitionId, query.competition_id));
        }

        if (query.participant_id) {
          filters.push(eq(submissions.participantId, query.participant_id));
        }

        if (query.topic_id) {
          filters.push(eq(submissions.topicId, query.topic_id));
        }

        const where = and(...filters);

        return yield* database.paginate(query, {
          count: (db) =>
            db
              .select({ count: count() })
              .from(submissions)
              .innerJoin(participants, eq(participants.id, submissions.participantId))
              .where(where),
          items: (db, { limit, offset }) =>
            db
              .select(columns)
              .from(submissions)
              .innerJoin(participants, eq(participants.id, submissions.participantId))
              .where(where)
              .orderBy(submissions.id)
              .limit(limit)
              .offset(offset),
        });
      });

      const get = Effect.fn("SubmissionsService.get")(function* (caller: User, id: string) {
        return yield* database.firstRowOrFail(
          (db) =>
            db
              .select(columns)
              .from(submissions)
              .innerJoin(participants, eq(participants.id, submissions.participantId))
              .where(and(readable(caller), eq(submissions.id, id))),
          () => new SubmissionNotFound(),
        );
      });

      return SubmissionsService.of({ list, get });
    }),
  );
}
