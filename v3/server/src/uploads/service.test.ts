import { expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { CompetitionRepo } from "../competitions/CompetitionRepo.ts";
import { CompetitionsService } from "../competitions/service.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { createOrganization, createUser, rolledBack, runner, type Tx } from "../db/testDb.ts";
import { LiveService } from "../live/service.ts";
import { ParticipantRepo } from "../participants/ParticipantRepo.ts";
import { ProgressService } from "../participants/ProgressService.ts";
import { ParticipantsService } from "../participants/service.ts";
import { PermissionsService } from "../permissions/service.ts";
import { RoundEnrollment } from "../rounds/RoundEnrollment.ts";
import { Storage } from "../storage/Storage.ts";
import { TopicsService } from "../topics/service.ts";
import { TopicRepo } from "../topics/TopicRepo.ts";
import { ValidationsService } from "../validations/service.ts";
import { photoObjectKey, UploadsService } from "./service.ts";
import { buildTestJpegWithExif } from "./testJpeg.ts";

const makeUploadHarness = (tx: Tx) => {
  const storageLayer = Storage.memory();

  const sharedDeps = Layer.mergeAll(PermissionsService.layer, TopicRepo.layer);

  const base = Layer.mergeAll(
    sharedDeps,
    CompetitionRepo.layer,
    ParticipantRepo.layer,
    ProgressService.layer,
    RoundEnrollment.layer,
    ValidationsService.layer.pipe(Layer.provide(sharedDeps)),
  );

  const provided = UploadsService.layer.pipe(
    Layer.provideMerge(storageLayer),
    Layer.provide(base),
    Layer.provide(Db.fromClient(tx)),
  );

  const run = <A, E>(f: (uploads: UploadsService["Service"], storage: Storage["Service"]) => Effect.Effect<A, E>) =>
    Effect.runPromise(
      Effect.gen(function* () {
        const uploads = yield* UploadsService;
        const storage = yield* Storage;

        return yield* f(uploads, storage);
      }).pipe(Effect.provide(provided)),
    );

  const fails = <A, E extends Record<"_tag", string>>(
    f: (uploads: UploadsService["Service"], storage: Storage["Service"]) => Effect.Effect<A, E>,
  ) => run((uploads, storage) => Effect.flip(f(uploads, storage))).then((error) => error._tag);

  return { run, fails };
};

const setupOpenMarathon = async (tx: Tx) => {
  const owner = await createUser(tx, "Owner");
  const orgId = await createOrganization(tx, owner);
  const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);
  const topics = runner(tx, TopicsService, TopicsService.layer);
  const live = runner(tx, LiveService, LiveService.layer.pipe(Layer.provide(ParticipantsService.layer)));

  const competition = await competitions.run((c) =>
    c.create(owner, {
      organization_id: orgId,
      name: `Autumn Marathon ${crypto.randomUUID().slice(0, 8)}`,
      time_zone: "Europe/Stockholm",
    }),
  );

  const topic1 = await topics.run((t) => t.create(owner, competition.id, "Shadows"));
  const topic2 = await topics.run((t) => t.create(owner, competition.id, "Light"));
  const topic3 = await topics.run((t) => t.create(owner, competition.id, "Motion"));

  await competitions.run((c) => c.publish(owner, competition.id));
  await competitions.run((c) => c.update(owner, competition.id, { opens_at: new Date(Date.now() - 60_000) }));

  const adaUser = await createUser(tx, "Ada");
  const adaCaller = { user: adaUser, guestTokens: [] };

  const registered = await live.run((l) =>
    l.register(adaUser, competition.id, { first_name: "Ada", last_name: "Lovelace" }),
  );

  return {
    owner,
    competition,
    topics: [topic1, topic2, topic3] as const,
    participant: registered.participant,
    caller: adaCaller,
    competitions,
  };
};

test("prepare and commit a batch of photos, storing EXIF and updating submissions", () =>
  rolledBack(async (tx) => {
    const { competition, topics, participant, caller } = await setupOpenMarathon(tx);
    const { run } = makeUploadHarness(tx);
    const jpeg = buildTestJpegWithExif();

    const result = await run((uploads, storage) =>
      Effect.gen(function* () {
        const prepared = yield* uploads.prepare(caller, {
          participant_id: participant.id,
          items: [
            { topic_id: topics[0].id, content_type: "image/jpeg", byte_size: jpeg.byteLength },
            { topic_id: topics[1].id, content_type: "image/jpeg", byte_size: jpeg.byteLength },
          ],
        });

        for (const item of prepared.items) {
          yield* storage.put(photoObjectKey(competition.id, participant.id, item.photo_id), jpeg, {
            contentType: "image/jpeg",
          });
        }

        const committed = yield* uploads.commit(caller, {
          participant_id: participant.id,
          items: prepared.items.map((item) => ({ topic_id: item.topic_id, photo_id: item.photo_id })),
        });

        return { prepared, committed };
      }),
    );

    expect(result.prepared.items).toHaveLength(2);
    expect(result.committed.rejected).toEqual([]);
    expect(result.committed.committed).toHaveLength(2);
    expect(result.committed.committed[0]?.photo.exif?.camera).toBe("Fujifilm X-T5");

    const storedPhotos = await tx.select().from(model.photos).where(eq(model.photos.participantId, participant.id));

    const storedSubmissions = await tx
      .select()
      .from(model.submissions)
      .where(eq(model.submissions.participantId, participant.id));

    const [participantRow] = await tx
      .select({ submissionCount: model.participants.submissionCount })
      .from(model.participants)
      .where(eq(model.participants.id, participant.id));

    expect(storedPhotos).toHaveLength(2);
    expect(storedSubmissions).toHaveLength(2);
    expect(participantRow?.submissionCount).toBe(2);
  }));

test("commit saves valid files and reports missing or invalid files in rejected (Option A)", () =>
  rolledBack(async (tx) => {
    const { competition, topics, participant, caller } = await setupOpenMarathon(tx);
    const { run } = makeUploadHarness(tx);
    const jpeg = buildTestJpegWithExif();

    const committed = await run((uploads, storage) =>
      Effect.gen(function* () {
        const prepared = yield* uploads.prepare(caller, {
          participant_id: participant.id,
          items: [
            { topic_id: topics[0].id, content_type: "image/jpeg", byte_size: jpeg.byteLength },
            { topic_id: topics[1].id, content_type: "image/jpeg", byte_size: 100 },
            { topic_id: topics[2].id, content_type: "image/jpeg", byte_size: 100 },
          ],
        });

        const [first, second, third] = prepared.items;

        yield* storage.put(photoObjectKey(competition.id, participant.id, first!.photo_id), jpeg);
        yield* storage.put(
          photoObjectKey(competition.id, participant.id, second!.photo_id),
          new TextEncoder().encode("corrupt data"),
        );

        return yield* uploads.commit(caller, {
          participant_id: participant.id,
          items: [
            { topic_id: first!.topic_id, photo_id: first!.photo_id },
            { topic_id: second!.topic_id, photo_id: second!.photo_id },
            { topic_id: third!.topic_id, photo_id: third!.photo_id },
          ],
        });
      }),
    );

    expect(committed.committed).toHaveLength(1);
    expect(committed.committed[0]?.topic_id).toBe(topics[0].id);
    expect(committed.rejected).toHaveLength(2);
    expect(committed.rejected.find((entry) => entry.topic_id === topics[1].id)?.reason).toBe("unsupported_format");
    expect(committed.rejected.find((entry) => entry.topic_id === topics[2].id)?.reason).toBe("missing_file");
  }));

test("replacing a submission keeps the old photo row and allows re-assigning existing photos", () =>
  rolledBack(async (tx) => {
    const { competition, topics, participant, caller } = await setupOpenMarathon(tx);
    const { run } = makeUploadHarness(tx);
    const jpeg = buildTestJpegWithExif();

    const { firstPhotoId, secondPhotoId } = await run((uploads, storage) =>
      Effect.gen(function* () {
        const p1 = yield* uploads.prepare(caller, {
          participant_id: participant.id,
          items: [{ topic_id: topics[0].id, content_type: "image/jpeg", byte_size: jpeg.byteLength }],
        });

        const firstId = p1.items[0]!.photo_id;

        yield* storage.put(photoObjectKey(competition.id, participant.id, firstId), jpeg);
        yield* uploads.commit(caller, {
          participant_id: participant.id,
          items: [{ topic_id: topics[0].id, photo_id: firstId }],
        });

        // Replace topic 0 with a new photo AND shift the first photo to topic 1 without re-uploading it.
        const p2 = yield* uploads.prepare(caller, {
          participant_id: participant.id,
          items: [{ topic_id: topics[0].id, content_type: "image/jpeg", byte_size: jpeg.byteLength }],
        });

        const secondId = p2.items[0]!.photo_id;

        yield* storage.put(photoObjectKey(competition.id, participant.id, secondId), jpeg);

        const shifted = yield* uploads.commit(caller, {
          participant_id: participant.id,
          items: [
            { topic_id: topics[0].id, photo_id: secondId },
            { topic_id: topics[1].id, photo_id: firstId },
          ],
        });

        expect(shifted.rejected).toEqual([]);
        expect(shifted.committed).toHaveLength(2);

        return { firstPhotoId: firstId, secondPhotoId: secondId };
      }),
    );

    const allPhotos = await tx.select().from(model.photos).where(eq(model.photos.participantId, participant.id));

    const allSubmissions = await tx
      .select()
      .from(model.submissions)
      .where(eq(model.submissions.participantId, participant.id));

    expect(allPhotos).toHaveLength(2);
    expect(allSubmissions.find((s) => s.topicId === topics[0].id)?.photoId).toBe(secondPhotoId);
    expect(allSubmissions.find((s) => s.topicId === topics[1].id)?.photoId).toBe(firstPhotoId);
  }));

test("prepare rejects duplicate topics, closed events, and unowned participants", () =>
  rolledBack(async (tx) => {
    const { owner, competition, topics, participant, caller, competitions } = await setupOpenMarathon(tx);
    const { fails } = makeUploadHarness(tx);
    const stranger = { user: await createUser(tx, "Eve"), guestTokens: [] };

    expect(
      await fails((uploads) =>
        uploads.prepare(caller, {
          participant_id: participant.id,
          items: [
            { topic_id: topics[0].id, content_type: "image/jpeg", byte_size: 100 },
            { topic_id: topics[0].id, content_type: "image/jpeg", byte_size: 100 },
          ],
        }),
      ),
    ).toBe("DuplicateTopics");

    expect(
      await fails((uploads) =>
        uploads.prepare(stranger, {
          participant_id: participant.id,
          items: [{ topic_id: topics[0].id, content_type: "image/jpeg", byte_size: 100 }],
        }),
      ),
    ).toBe("ParticipantNotFound");

    await competitions.run((c) => c.update(owner, competition.id, { closes_at: new Date(Date.now() - 1_000) }));

    expect(
      await fails((uploads) =>
        uploads.prepare(caller, {
          participant_id: participant.id,
          items: [{ topic_id: topics[0].id, content_type: "image/jpeg", byte_size: 100 }],
        }),
      ),
    ).toBe("TopicNotOpen");
  }));

test("commit short-circuits closed competitions with topic_not_open without touching storage", () =>
  rolledBack(async (tx) => {
    const { owner, competition, topics, participant, caller, competitions } = await setupOpenMarathon(tx);
    const { run } = makeUploadHarness(tx);

    await competitions.run((c) => c.update(owner, competition.id, { closes_at: new Date(Date.now() - 1_000) }));

    const result = await run((uploads) =>
      uploads.commit(caller, {
        participant_id: participant.id,
        items: [
          { topic_id: topics[0].id, photo_id: crypto.randomUUID() },
          { topic_id: topics[1].id, photo_id: crypto.randomUUID() },
        ],
      }),
    );

    expect(result.committed).toEqual([]);
    expect(result.rejected).toHaveLength(2);
    expect(result.rejected.every((entry) => entry.reason === "topic_not_open")).toBe(true);
  }));
