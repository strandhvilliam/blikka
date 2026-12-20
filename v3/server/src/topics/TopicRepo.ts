import { and, count, eq, isNull } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";

const { topics } = model;

export const liveTopicsIn = (competitionId: string) =>
  and(eq(topics.competitionId, competitionId), isNull(topics.deletedAt));

export type LiveTopicRow = {
  readonly id: string;
  readonly sponsorId: string | null;
  readonly position: number;
  readonly name: string;
  readonly opensAt: Date | null;
  readonly closesAt: Date | null;
};

export class TopicRepo extends Context.Service<
  TopicRepo,
  {
    readonly countLiveTopics: (competitionId: string) => Effect.Effect<number>;
    readonly hasLiveTopic: (competitionId: string, topicId: string) => Effect.Effect<boolean>;
    readonly listLiveTopics: (competitionId: string) => Effect.Effect<Array<LiveTopicRow>>;
  }
>()("blikka/topics/TopicRepo") {
  static readonly layer = Layer.effect(
    TopicRepo,
    Effect.gen(function* () {
      const database = yield* Db;

      const countLiveTopics = Effect.fn("TopicRepo.countLiveTopics")(function* (competitionId: string) {
        const row = yield* database.firstRow((db) =>
          db.select({ n: count() }).from(topics).where(liveTopicsIn(competitionId)),
        );

        return row?.n ?? 0;
      });

      const hasLiveTopic = Effect.fn("TopicRepo.hasLiveTopic")(function* (competitionId: string, topicId: string) {
        const row = yield* database.firstRow((db) =>
          db
            .select({ id: topics.id })
            .from(topics)
            .where(and(eq(topics.id, topicId), liveTopicsIn(competitionId))),
        );

        return Boolean(row);
      });

      const listLiveTopics = Effect.fn("TopicRepo.listLiveTopics")(function* (competitionId: string) {
        return yield* database.query((db) =>
          db
            .select({
              id: topics.id,
              sponsorId: topics.sponsorId,
              position: topics.position,
              name: topics.name,
              opensAt: topics.opensAt,
              closesAt: topics.closesAt,
            })
            .from(topics)
            .where(liveTopicsIn(competitionId))
            .orderBy(topics.position),
        );
      });

      return TopicRepo.of({ countLiveTopics, hasLiveTopic, listLiveTopics });
    }),
  );
}
