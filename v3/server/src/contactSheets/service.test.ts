import { DEFAULT_CONTACT_SHEET_CONFIG } from "@blikka/photos/contactSheet";
import { expect, test } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { CompetitionRepo } from "../competitions/CompetitionRepo.ts";
import { CompetitionsService } from "../competitions/service.ts";
import { Db } from "../db/Db.ts";
import { createOrganization, createUser, rolledBack, runner, type Tx } from "../db/testDb.ts";
import { LiveService } from "../live/service.ts";
import { ImageTransformer } from "../media/ImageTransformer.ts";
import { MediaService } from "../media/service.ts";
import { ParticipantRepo } from "../participants/ParticipantRepo.ts";
import { ProgressService } from "../participants/ProgressService.ts";
import { ParticipantsService } from "../participants/service.ts";
import { PermissionsService } from "../permissions/service.ts";
import { SponsorRepo } from "../sponsors/SponsorRepo.ts";
import { Storage } from "../storage/Storage.ts";
import { TopicRepo } from "../topics/TopicRepo.ts";
import { TopicsService } from "../topics/service.ts";
import { photoObjectKey, UploadsService } from "../uploads/service.ts";
import { buildTestJpegWithExif } from "../uploads/testJpeg.ts";
import { ValidationsService } from "../validations/service.ts";
import { ContactSheetQueue } from "./ContactSheetQueue.ts";
import { ContactSheetRenderError, ContactSheetRenderer } from "./ContactSheetRenderer.ts";
import type { ContactSheetJob, RenderContactSheetRequest, RenderContactSheetResponse } from "./schemas.ts";
import { ContactSheetsService } from "./service.ts";

const makeHarness = (
  tx: Tx,
  renderImpl: (
    request: RenderContactSheetRequest,
  ) => Effect.Effect<RenderContactSheetResponse, ContactSheetRenderError>,
) => {
  const queued: Array<ContactSheetJob> = [];
  const renderedRequests: Array<RenderContactSheetRequest> = [];
  const storageLayer = Storage.memory();

  const sharedDeps = Layer.mergeAll(PermissionsService.layer, TopicRepo.layer);

  const mediaLayer = MediaService.layer({
    secret: "test-secret",
    baseUrl: "http://media.test",
  }).pipe(Layer.provide(Layer.mergeAll(storageLayer, ImageTransformer.passthrough)));

  const base = Layer.mergeAll(
    sharedDeps,
    mediaLayer,
    CompetitionRepo.layer,
    ParticipantRepo.layer,
    ProgressService.layer,
    SponsorRepo.layer.pipe(Layer.provide(mediaLayer)),
    ValidationsService.layer.pipe(Layer.provide(sharedDeps)),
  );

  const rendererLayer = ContactSheetRenderer.fake((request) => {
    renderedRequests.push(request);

    return renderImpl(request);
  });

  const queueLayer = ContactSheetQueue.memory((jobs) => {
    queued.push(...jobs);
  });

  const services = Layer.mergeAll(CompetitionsService.layer, UploadsService.layer, ContactSheetsService.layer).pipe(
    Layer.provideMerge(storageLayer),
    Layer.provideMerge(queueLayer),
    Layer.provideMerge(rendererLayer),
    Layer.provide(base),
    Layer.provide(Db.fromClient(tx)),
  );

  const run = <A, E>(
    f: (
      sheets: ContactSheetsService["Service"],
      uploads: UploadsService["Service"],
      storage: Storage["Service"],
      competitions: CompetitionsService["Service"],
    ) => Effect.Effect<A, E>,
  ) =>
    Effect.runPromise(
      Effect.gen(function* () {
        const sheets = yield* ContactSheetsService;
        const uploads = yield* UploadsService;
        const storage = yield* Storage;
        const competitions = yield* CompetitionsService;

        return yield* f(sheets, uploads, storage, competitions);
      }).pipe(Effect.provide(services)),
    );

  return { run, queued, renderedRequests, services };
};

const setupOpenCompetitionWithPhotos = async (tx: Tx) => {
  const owner = await createUser(tx, "Owner");
  const adaUser = await createUser(tx, "Ada");
  const bobUser = await createUser(tx, "Bob");
  const orgId = await createOrganization(tx, owner);

  const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);
  const topics = runner(tx, TopicsService, TopicsService.layer);
  const live = runner(tx, LiveService, LiveService.layer.pipe(Layer.provide(ParticipantsService.layer)));

  const competition = await competitions.run((c) =>
    c.create(owner, {
      organization_id: orgId,
      name: `Print Marathon ${crypto.randomUUID().slice(0, 8)}`,
      time_zone: "Europe/Stockholm",
    }),
  );

  await competitions.run((c) =>
    c.update(owner, competition.id, {
      reference_prefix: "SFM",
      reference_digits: 4,
      contact_sheet_config: {
        ...DEFAULT_CONTACT_SHEET_CONFIG,
        preset: "a3",
        paper: "charcoal",
        fit_mode: "mat",
        corner_radius: 12,
      },
    }),
  );

  const topic1 = await topics.run((t) => t.create(owner, competition.id, "Shadows"));
  const topic2 = await topics.run((t) => t.create(owner, competition.id, "Light"));

  await competitions.run((c) => c.publish(owner, competition.id));
  await competitions.run((c) =>
    c.update(owner, competition.id, {
      opens_at: new Date(Date.now() - 60_000),
      closes_at: new Date(Date.now() + 3_600_000),
    }),
  );

  const adaReg = await live.run((l) =>
    l.register(adaUser, competition.id, { first_name: "Ada", last_name: "Lovelace" }),
  );

  const bobReg = await live.run((l) =>
    l.register(bobUser, competition.id, { first_name: "Bob", last_name: "Builder" }),
  );

  return {
    owner,
    adaUser,
    bobUser,
    competition,
    topics: [topic1, topic2],
    ada: adaReg.participant,
    bob: bobReg.participant,
  };
};

test("applies competition contact_sheet_config, detects stale sheets on config change, and serves preview/downloads", () =>
  rolledBack(async (tx) => {
    const fixture = await setupOpenCompetitionWithPhotos(tx);

    const harness = makeHarness(tx, () =>
      Effect.succeed({
        ok: true,
        byteSize: 245_120,
        pageCount: 1,
        renderedFrames: 1,
      }),
    );

    const jpeg = buildTestJpegWithExif();

    await harness.run((_sheets, uploads, storage) =>
      Effect.gen(function* () {
        const prepared = yield* uploads.prepare(
          { user: fixture.adaUser, guestTokens: [] },
          {
            participant_id: fixture.ada.id,
            items: [{ topic_id: fixture.topics[0]!.id, content_type: "image/jpeg", byte_size: jpeg.byteLength }],
          },
        );

        const photoId = prepared.items[0]!.photo_id;

        yield* storage.put(photoObjectKey(fixture.competition.id, fixture.ada.id, photoId), jpeg, {
          contentType: "image/jpeg",
        });

        yield* uploads.commit(
          { user: fixture.adaUser, guestTokens: [] },
          {
            participant_id: fixture.ada.id,
            items: [{ topic_id: fixture.topics[0]!.id, photo_id: photoId }],
          },
        );
      }),
    );

    // Preview endpoint returns signed photo URL for topic 1 and null for topic 2.
    const preview = await harness.run((sheets) => sheets.getParticipantPreview(fixture.owner, fixture.ada.id));
    expect(preview.reference).toBe("SFM-0001");
    expect(preview.frames).toHaveLength(2);
    expect(preview.frames[0]!.photo_url).not.toBeNull();
    expect(preview.frames[1]!.photo_url).toBeNull();

    // Bob has no photos.
    const bobFailure = await Effect.runPromise(
      Effect.gen(function* () {
        const sheets = yield* ContactSheetsService;

        return yield* Effect.flip(sheets.generateForParticipant(fixture.owner, fixture.bob.id));
      }).pipe(Effect.provide(harness.services)),
    );

    expect(bobFailure._tag).toBe("ParticipantHasNoPhotos");

    // Batch generation queues Ada using the competition's saved charcoal A3 mat config.
    const batch = await harness.run((sheets) => sheets.generateForCompetition(fixture.owner, fixture.competition.id));

    expect(batch.queued).toBe(1);
    expect(harness.queued).toHaveLength(1);

    await harness.run((sheets) => sheets.processJob(harness.queued[0]!));

    expect(harness.renderedRequests).toHaveLength(1);
    const req = harness.renderedRequests[0]!;
    expect(req.config.preset).toBe("a3");
    expect(req.config.paper).toBe("charcoal");
    expect(req.config.fit_mode).toBe("mat");
    expect(req.config.corner_radius).toBe(12);
    expect(req.palette.fill).toBe("#18181a");
    expect(req.reference).toBe("SFM-0001");

    const summaryBeforeEdit = await harness.run((sheets) =>
      sheets.getCompetitionSummary(fixture.owner, fixture.competition.id),
    );

    expect(summaryBeforeEdit.ready).toBe(1);
    expect(summaryBeforeEdit.stale).toBe(0);

    // Editing the competition's contact_sheet_config marks existing ready sheets as stale.
    await harness.run((_sheets, _uploads, _storage, competitions) =>
      competitions.update(fixture.owner, fixture.competition.id, {
        contact_sheet_config: {
          ...DEFAULT_CONTACT_SHEET_CONFIG,
          preset: "classic",
          paper: "warm_paper",
        },
      }),
    );

    const summaryAfterEdit = await harness.run((sheets) =>
      sheets.getCompetitionSummary(fixture.owner, fixture.competition.id),
    );

    expect(summaryAfterEdit.ready).toBe(1);
    expect(summaryAfterEdit.stale).toBe(1);

    // only_stale queues Ada again for the new config.
    const staleBatch = await harness.run((sheets) =>
      sheets.generateForCompetition(fixture.owner, fixture.competition.id, { only_stale: true }),
    );

    expect(staleBatch.queued).toBe(1);

    // Download works for organizer and participant, rejected for Bob.
    const ownList = await harness.run((sheets) =>
      sheets.listOwnForParticipant({ user: fixture.adaUser, guestTokens: [] }, fixture.ada.id),
    );

    expect(ownList.items).toHaveLength(1);

    const bobError = await Effect.runPromise(
      Effect.gen(function* () {
        const sheets = yield* ContactSheetsService;

        return yield* Effect.flip(
          sheets.getOwnDownload({ user: fixture.bobUser, guestTokens: [] }, ownList.items[0]!.id),
        );
      }).pipe(Effect.provide(harness.services)),
    );

    expect(bobError._tag).toBe("ContactSheetNotFound");
  }));

test("marks failed renders and supports only_failed retries", () =>
  rolledBack(async (tx) => {
    const fixture = await setupOpenCompetitionWithPhotos(tx);

    const harness = makeHarness(tx, () => Effect.fail(new ContactSheetRenderError({ message: "Typst failed" })));
    const jpeg = buildTestJpegWithExif();

    await harness.run((_sheets, uploads, storage) =>
      Effect.gen(function* () {
        const prepared = yield* uploads.prepare(
          { user: fixture.adaUser, guestTokens: [] },
          {
            participant_id: fixture.ada.id,
            items: [{ topic_id: fixture.topics[0]!.id, content_type: "image/jpeg", byte_size: jpeg.byteLength }],
          },
        );

        const photoId = prepared.items[0]!.photo_id;

        yield* storage.put(photoObjectKey(fixture.competition.id, fixture.ada.id, photoId), jpeg, {
          contentType: "image/jpeg",
        });

        yield* uploads.commit(
          { user: fixture.adaUser, guestTokens: [] },
          {
            participant_id: fixture.ada.id,
            items: [{ topic_id: fixture.topics[0]!.id, photo_id: photoId }],
          },
        );
      }),
    );

    const sheet = await harness.run((sheets) => sheets.generateForParticipant(fixture.owner, fixture.ada.id));

    await harness.run((sheets) => sheets.processJob(harness.queued[0]!));

    const summary = await harness.run((sheets) => sheets.getCompetitionSummary(fixture.owner, fixture.competition.id));

    expect(summary.failed).toBe(1);
    expect(summary.items[0]!.id).toBe(sheet.id);
    expect(summary.items[0]!.error).toContain("Typst failed");

    const retryBatch = await harness.run((sheets) =>
      sheets.generateForCompetition(fixture.owner, fixture.competition.id, { only_failed: true }),
    );

    expect(retryBatch.queued).toBe(1);
  }));
