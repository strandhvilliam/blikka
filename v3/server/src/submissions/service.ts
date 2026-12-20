import { and, count, eq, inArray, isNull } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import type { Paginated } from "../kit/schemas.ts";
import { MediaService } from "../media/service.ts";
import { PermissionsService } from "../permissions/service.ts";
import { Storage } from "../storage/Storage.ts";
import { PHOTO_URL_TTL_SECONDS } from "../uploads/schemas.ts";
import { SubmissionNotFound, type Submission, type SubmissionListQuery } from "./schemas.ts";

const { submissions, participants, photos } = model;

const columns = {
  id: submissions.id,
  participant_id: submissions.participantId,
  topic_id: submissions.topicId,
  created_at: submissions.createdAt,
  updated_at: submissions.updatedAt,
  photo_id: photos.id,
  photo_object_key: photos.objectKey,
  photo_content_type: photos.contentType,
  photo_byte_size: photos.byteSize,
  photo_header_hash: photos.headerHash,
  photo_exif: photos.exif,
  photo_created_at: photos.createdAt,
};

type SubmissionRow = {
  readonly id: string;
  readonly participant_id: string;
  readonly topic_id: string;
  readonly created_at: Date;
  readonly updated_at: Date;
  readonly photo_id: string | null;
  readonly photo_object_key: string | null;
  readonly photo_content_type: string | null;
  readonly photo_byte_size: number | null;
  readonly photo_header_hash: string | null;
  readonly photo_exif: model.PhotoExif | null;
  readonly photo_created_at: Date | null;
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
      const storage = yield* Storage;
      const media = yield* MediaService;
      const { selectAccessibleCompetitionIds } = yield* PermissionsService;

      const hydrateSubmission = Effect.fn("SubmissionsService.hydrateSubmission")(function* (
        row: SubmissionRow,
      ): Effect.fn.Return<Submission> {
        if (
          row.photo_id === null ||
          row.photo_object_key === null ||
          row.photo_content_type === null ||
          row.photo_byte_size === null ||
          row.photo_created_at === null
        ) {
          return {
            id: row.id,
            participant_id: row.participant_id,
            topic_id: row.topic_id,
            photo: null,
            created_at: row.created_at,
            updated_at: row.updated_at,
          };
        }

        const [url, thumbUrl, viewUrl] = yield* Effect.all(
          [
            storage.presignGet({
              key: row.photo_object_key,
              expiresIn: PHOTO_URL_TTL_SECONDS,
            }),
            media.signUrl("thumb", row.photo_object_key),
            media.signUrl("view", row.photo_object_key),
          ],
          { concurrency: 3 },
        );

        return {
          id: row.id,
          participant_id: row.participant_id,
          topic_id: row.topic_id,
          photo: {
            id: row.photo_id,
            url,
            thumb_url: thumbUrl,
            view_url: viewUrl,
            content_type: row.photo_content_type,
            byte_size: row.photo_byte_size,
            header_hash: row.photo_header_hash,
            exif: row.photo_exif,
            created_at: row.photo_created_at,
          },
          created_at: row.created_at,
          updated_at: row.updated_at,
        };
      });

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

        const page = yield* database.paginate(query, {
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
              .leftJoin(photos, eq(photos.id, submissions.photoId))
              .where(where)
              .orderBy(submissions.id)
              .limit(limit)
              .offset(offset),
        });

        const items = yield* Effect.forEach(page.items, hydrateSubmission, { concurrency: 8 });

        return {
          items,
          pagination: page.pagination,
        };
      });

      const get = Effect.fn("SubmissionsService.get")(function* (caller: User, id: string) {
        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select(columns)
              .from(submissions)
              .innerJoin(participants, eq(participants.id, submissions.participantId))
              .leftJoin(photos, eq(photos.id, submissions.photoId))
              .where(and(readable(caller), eq(submissions.id, id))),
          () => new SubmissionNotFound(),
        );

        return yield* hydrateSubmission(row);
      });

      return SubmissionsService.of({ list, get });
    }),
  );
}
