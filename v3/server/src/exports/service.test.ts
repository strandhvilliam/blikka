import { expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { EXPORT_TOKEN_PREFIX } from "../auth/ExportSession.ts";
import { ClassesService } from "../classes/service.ts";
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
import { Storage } from "../storage/Storage.ts";
import { TopicRepo } from "../topics/TopicRepo.ts";
import { TopicsService } from "../topics/service.ts";
import { photoObjectKey, UploadsService } from "../uploads/service.ts";
import { buildTestJpegWithExif } from "../uploads/testJpeg.ts";
import { ValidationsService } from "../validations/service.ts";
import { exportMetaObjectKey, exportPageObjectKey } from "./format.ts";
import { ExportsService } from "./service.ts";

const makeHarness = (tx: Tx) => {
  const storageService = Effect.runSync(Effect.provide(Storage, Storage.memory()));
  const storageLayer = Layer.succeed(Storage, storageService);
  const sharedDeps = Layer.mergeAll(PermissionsService.layer, TopicRepo.layer);

  const base = Layer.mergeAll(
    sharedDeps,
    CompetitionRepo.layer,
    ParticipantRepo.layer,
    ProgressService.layer,
    ValidationsService.layer.pipe(Layer.provide(sharedDeps)),
  );

  const services = Layer.mergeAll(UploadsService.layer, ExportsService.layer).pipe(
    Layer.provideMerge(storageLayer),
    Layer.provide(base),
    Layer.provide(Db.fromClient(tx)),
  );

  const run = <A, E>(
    f: (
      exportsService: ExportsService["Service"],
      uploads: UploadsService["Service"],
      storage: Storage["Service"],
    ) => Effect.Effect<A, E>,
  ) =>
    Effect.runPromise(
      Effect.gen(function* () {
        const exportsService = yield* ExportsService;
        const uploads = yield* UploadsService;
        const storage = yield* Storage;

        return yield* f(exportsService, uploads, storage);
      }).pipe(Effect.provide(services)),
    );

  const fails = <A, E extends Record<"_tag", string>>(
    f: (
      exportsService: ExportsService["Service"],
      uploads: UploadsService["Service"],
      storage: Storage["Service"],
    ) => Effect.Effect<A, E>,
  ) => run((exportsService, uploads, storage) => Effect.flip(f(exportsService, uploads, storage))).then((e) => e._tag);

  return { run, fails };
};

const setupCompetitionWithPhotos = async (tx: Tx) => {
  const owner = await createUser(tx, "Owner");
  const outsider = await createUser(tx, "Outsider");
  const adaUser = await createUser(tx, "Ada Lovelace");
  const bobUser = await createUser(tx, "Bob Builder");
  const orgId = await createOrganization(tx, owner);

  const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);
  const topics = runner(tx, TopicsService, TopicsService.layer);
  const classes = runner(tx, ClassesService, ClassesService.layer);
  const live = runner(tx, LiveService, LiveService.layer.pipe(Layer.provide(ParticipantsService.layer)));

  const now = Date.now();

  const competition = await competitions.run((s) =>
    s.create(owner, {
      organization_id: orgId,
      name: `Stockholm Marathon ${crypto.randomUUID().slice(0, 8)}`,
      time_zone: "Europe/Stockholm",
    }),
  );

  await competitions.run((s) =>
    s.update(owner, competition.id, {
      reference_prefix: "STH",
      reference_digits: 4,
    }),
  );

  const topic1 = await topics.run((s) => s.create(owner, competition.id, "Morning Light"));
  const topic2 = await topics.run((s) => s.create(owner, competition.id, "City Pulse"));

  const fullClass = await classes.run((s) =>
    s.create(owner, { competition_id: competition.id, name: "24h", first_position: 1, topic_count: 2 }),
  );

  await competitions.run((s) => s.publish(owner, competition.id));

  await competitions.run((s) =>
    s.update(owner, competition.id, {
      opens_at: new Date(now - 60_000),
      closes_at: new Date(now + 60 * 60_000),
    }),
  );

  const ada = await live.run((s) =>
    s.register(adaUser, competition.id, {
      first_name: "Ada",
      last_name: "Lovelace",
      class_id: fullClass.id,
    }),
  );

  const bob = await live.run((s) =>
    s.register(bobUser, competition.id, {
      first_name: "Bob",
      last_name: "Builder",
      class_id: fullClass.id,
    }),
  );

  const harness = makeHarness(tx);

  const upload = async (user: typeof adaUser, participantId: string, topicId: string) => {
    const jpeg = buildTestJpegWithExif();

    await harness.run((_exports, uploads, storage) =>
      Effect.gen(function* () {
        const prepared = yield* uploads.prepare(
          { user, guestTokens: [] },
          {
            participant_id: participantId,
            items: [{ topic_id: topicId, content_type: "image/jpeg", byte_size: jpeg.byteLength }],
          },
        );

        const photoId = prepared.items[0]!.photo_id;
        yield* storage.put(photoObjectKey(competition.id, participantId, photoId), jpeg, {
          contentType: "image/jpeg",
        });

        const committed = yield* uploads.commit(
          { user, guestTokens: [] },
          {
            participant_id: participantId,
            items: [{ topic_id: topicId, photo_id: photoId }],
          },
        );

        expect(committed.committed).toHaveLength(1);
      }),
    );
  };

  await upload(adaUser, ada.participant.id, topic1.id);
  await upload(adaUser, ada.participant.id, topic2.id);
  await upload(bobUser, bob.participant.id, topic1.id);

  return {
    owner,
    outsider,
    competition,
    topic1,
    topic2,
    fullClass,
    ada: ada.participant,
    bob: bob.participant,
    harness,
  };
};

test("creates chunked manifests, serves presigned pages via scoped token, and revokes cleanly", async () => {
  await rolledBack(async (tx) => {
    const { owner, outsider, competition, topic1, harness } = await setupCompetitionWithPhotos(tx);

    const created = await harness.run((exportsService) =>
      exportsService.create(owner, competition.id, {
        scope: "all",
        layout: "by_participant",
        include_metadata_csv: true,
        page_size: 2,
      }),
    );

    expect(created.token.startsWith(EXPORT_TOKEN_PREFIX)).toBe(true);
    expect(created.export.total_files).toBe(4);
    expect(created.export.page_count).toBe(2);
    expect(created.export.page_size).toBe(2);

    const listed = await harness.run((exportsService) => exportsService.list(owner, competition.id));
    expect(listed.items).toHaveLength(1);
    expect(listed.items[0]?.id).toBe(created.export.id);

    const outsiderTag = await harness.fails((exportsService) => exportsService.list(outsider, competition.id));
    expect(outsiderTag).toBe("CompetitionNotFound");

    const info = await harness.run((exportsService) => exportsService.current(created.token));
    expect(info.competition_name).toBe(competition.name);
    expect(info.total_files).toBe(4);
    expect(info.page_count).toBe(2);

    const page0 = await harness.run((exportsService) => exportsService.page(created.token, 0));
    expect(page0.page).toBe(0);
    expect(page0.next_page).toBe(1);
    expect(page0.items).toHaveLength(2);
    expect(page0.items[0]?.path).toBe(`${competition.slug}/24h/STH-0001/01.jpg`);
    expect(page0.items[0]?.url).toContain("http://storage.test/get/");

    const page1 = await harness.run((exportsService) => exportsService.page(created.token, 1));
    expect(page1.page).toBe(1);
    expect(page1.next_page).toBeNull();
    expect(page1.items.map((item) => item.path)).toContain(`${competition.slug}/submissions.csv`);

    const missingPage = await harness.fails((exportsService) => exportsService.page(created.token, 2));
    expect(missingPage).toBe("ExportPageNotFound");

    // Topic-scoped anonymized export
    const topicExport = await harness.run((exportsService) =>
      exportsService.create(owner, competition.id, {
        scope: "topic",
        scope_id: topic1.id,
        layout: "by_topic",
        anonymize: true,
        include_metadata_csv: false,
      }),
    );

    expect(topicExport.export.total_files).toBe(2);
    const topicPage = await harness.run((exportsService) => exportsService.page(topicExport.token, 0));
    expect(topicPage.items.map((item) => item.path)).toEqual([
      `${competition.slug}/01/24h/STH-0001.jpg`,
      `${competition.slug}/01/24h/STH-0002.jpg`,
    ]);

    // Revoking clears token and deletes manifest + csv objects from storage
    await harness.run((exportsService) => exportsService.revoke(owner, created.export.id));

    const revokedTag = await harness.fails((exportsService) => exportsService.current(created.token));
    expect(revokedTag).toBe("ExportTokenInvalid");

    const storageRemaining = await harness.run((_exports, _uploads, storage) =>
      Effect.all(
        [
          storage.head(exportPageObjectKey(competition.id, created.export.id, 0)),
          storage.head(exportPageObjectKey(competition.id, created.export.id, 1)),
          storage.head(exportMetaObjectKey(competition.id, created.export.id, "submissions.csv")),
        ],
        { concurrency: 3 },
      ),
    );

    expect(storageRemaining).toEqual([null, null, null]);
  });
});

test("rejects expired tokens and invalid scopes", async () => {
  await rolledBack(async (tx) => {
    const { owner, competition, harness } = await setupCompetitionWithPhotos(tx);

    const invalidScopeTag = await harness.fails((exportsService) =>
      exportsService.create(owner, competition.id, {
        scope: "topic",
      }),
    );

    expect(invalidScopeTag).toBe("ExportInvalidScope");

    const created = await harness.run((exportsService) =>
      exportsService.create(owner, competition.id, { scope: "all" }),
    );

    await tx
      .update(model.exports)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(model.exports.id, created.export.id));

    const expiredTag = await harness.fails((exportsService) => exportsService.current(created.token));
    expect(expiredTag).toBe("ExportExpired");
  });
});
