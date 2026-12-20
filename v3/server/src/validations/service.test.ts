import { expect, test } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { CompetitionRepo } from "../competitions/CompetitionRepo.ts";
import { CompetitionsService } from "../competitions/service.ts";
import { Db } from "../db/Db.ts";
import { createOrganization, createUser, rolledBack, runner, type Tx } from "../db/testDb.ts";
import { LiveService } from "../live/service.ts";
import { ParticipantRepo } from "../participants/ParticipantRepo.ts";
import { ProgressService } from "../participants/ProgressService.ts";
import { ParticipantsService } from "../participants/service.ts";
import { PermissionsService } from "../permissions/service.ts";
import { Storage } from "../storage/Storage.ts";
import { TopicsService } from "../topics/service.ts";
import { TopicRepo } from "../topics/TopicRepo.ts";
import { photoObjectKey, UploadsService } from "../uploads/service.ts";
import { buildTestJpegWithExif } from "../uploads/testJpeg.ts";
import { ValidationsService } from "./service.ts";

// Minimal valid 1x1 JPEG with zero EXIF metadata.
const MINIMAL_JPEG_NO_EXIF = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9,
]);

// Minimal PNG magic header with zero EXIF metadata.
const MINIMAL_PNG_NO_EXIF = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

const makeHarness = (tx: Tx) => {
  const storageLayer = Storage.memory();
  const sharedDeps = Layer.mergeAll(PermissionsService.layer, TopicRepo.layer);

  const base = Layer.mergeAll(
    sharedDeps,
    CompetitionRepo.layer,
    ParticipantRepo.layer,
    ProgressService.layer,
    ValidationsService.layer.pipe(Layer.provide(sharedDeps)),
  );

  const provided = UploadsService.layer.pipe(
    Layer.provideMerge(storageLayer),
    Layer.provideMerge(base),
    Layer.provide(Db.fromClient(tx)),
  );

  const run = <A, E>(
    f: (
      uploads: UploadsService["Service"],
      storage: Storage["Service"],
      validations: ValidationsService["Service"],
    ) => Effect.Effect<A, E>,
  ) =>
    Effect.runPromise(
      Effect.gen(function* () {
        const uploads = yield* UploadsService;
        const storage = yield* Storage;
        const validations = yield* ValidationsService;

        return yield* f(uploads, storage, validations);
      }).pipe(Effect.provide(provided)),
    );

  return { run };
};

test("commit evaluates competition rules, flags missing EXIF as unverified, preserves overrules, and revalidates on rule changes", () =>
  rolledBack(async (tx) => {
    const owner = await createUser(tx, "Owner");
    const orgId = await createOrganization(tx, owner);
    const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);
    const topics = runner(tx, TopicsService, TopicsService.layer);
    const live = runner(tx, LiveService, LiveService.layer.pipe(Layer.provide(ParticipantsService.layer)));
    const participants = runner(tx, ParticipantsService, ParticipantsService.layer);
    const harness = makeHarness(tx);

    const competition = await competitions.run((s) =>
      s.create(owner, { organization_id: orgId, name: "Stockholm Marathon", time_zone: "Europe/Stockholm" }),
    );

    const t1 = await topics.run((s) => s.create(owner, competition.id, "Morning"));
    const t2 = await topics.run((s) => s.create(owner, competition.id, "Evening"));

    const opensAt = new Date("2026-07-12T08:00:00.000Z");
    const closesAt = new Date("2099-07-12T20:00:00.000Z");

    await competitions.run((s) =>
      s.update(owner, competition.id, {
        opens_at: opensAt,
        closes_at: closesAt,
        validation_rules: [
          { rule: "within_timeframe", enabled: true, severity: "warning", grace_minutes: 10 },
          { rule: "missing_exif", enabled: true, severity: "warning" },
          { rule: "allowed_formats", enabled: true, severity: "error", formats: ["image/jpeg"] },
        ],
      }),
    );

    await competitions.run((s) => s.publish(owner, competition.id));

    const { participant } = await live.run((s) =>
      s.register(owner, competition.id, { first_name: "Ada", last_name: "Lovelace", email: owner.email }),
    );

    const caller = { user: owner, guestTokens: [] };

    // 1. Upload PNG when allowed_formats is error + jpeg-only -> rejected at commit.
    const preparedPng = await harness.run((uploads) =>
      uploads.prepare(caller, {
        participant_id: participant.id,
        items: [{ topic_id: t1.id, content_type: "image/png", byte_size: MINIMAL_PNG_NO_EXIF.byteLength }],
      }),
    );

    const pngSlot = preparedPng.items[0]!;

    const pngCommit = await harness.run((uploads, storage) =>
      Effect.gen(function* () {
        yield* storage.put(photoObjectKey(competition.id, participant.id, pngSlot.photo_id), MINIMAL_PNG_NO_EXIF, {
          contentType: "image/png",
        });

        return yield* uploads.commit(caller, {
          participant_id: participant.id,
          items: [{ topic_id: t1.id, photo_id: pngSlot.photo_id }],
        });
      }),
    );

    expect(pngCommit.committed).toHaveLength(0);
    expect(pngCommit.rejected).toEqual([{ topic_id: t1.id, photo_id: pngSlot.photo_id, reason: "format_not_allowed" }]);

    // 2. Upload JPEG with no EXIF -> committed, marked unverified (not blocked!).
    const preparedNoExif = await harness.run((uploads) =>
      uploads.prepare(caller, {
        participant_id: participant.id,
        items: [{ topic_id: t1.id, content_type: "image/jpeg", byte_size: MINIMAL_JPEG_NO_EXIF.byteLength }],
      }),
    );

    const slot1 = preparedNoExif.items[0]!;

    const commit1 = await harness.run((uploads, storage) =>
      Effect.gen(function* () {
        yield* storage.put(photoObjectKey(competition.id, participant.id, slot1.photo_id), MINIMAL_JPEG_NO_EXIF, {
          contentType: "image/jpeg",
        });

        return yield* uploads.commit(caller, {
          participant_id: participant.id,
          items: [{ topic_id: t1.id, photo_id: slot1.photo_id }],
        });
      }),
    );

    expect(commit1.committed).toHaveLength(1);
    expect(commit1.validation?.status).toBe("unverified");
    expect(commit1.validation?.findings[0]?.code).toBe("missing_exif");

    const loadedValidation = await harness.run((_u, _s, validations) =>
      validations.getParticipant(owner, participant.id),
    );

    expect(loadedValidation.status).toBe("unverified");
    expect(loadedValidation.findings).toHaveLength(1);

    // 3. Organizer overrules the missing_exif finding -> participant becomes passed.
    const findingId = loadedValidation.findings[0]!.id;

    await harness.run((_u, _s, validations) => validations.overruleFinding(owner, findingId, true));

    const afterOverrule = await participants.run((s) => s.get(owner, participant.id));

    expect(afterOverrule.validation_status).toBe("passed");
    expect(afterOverrule.validation_flag_count).toBe(0);

    // 4. Participant uploads topic 2 with valid EXIF -> topic 1's overrule is preserved!
    const validJpeg = buildTestJpegWithExif();

    const prepared2 = await harness.run((uploads) =>
      uploads.prepare(caller, {
        participant_id: participant.id,
        items: [{ topic_id: t2.id, content_type: "image/jpeg", byte_size: validJpeg.byteLength }],
      }),
    );

    const slot2 = prepared2.items[0]!;

    const commit2 = await harness.run((uploads, storage) =>
      Effect.gen(function* () {
        yield* storage.put(photoObjectKey(competition.id, participant.id, slot2.photo_id), validJpeg, {
          contentType: "image/jpeg",
        });

        return yield* uploads.commit(caller, {
          participant_id: participant.id,
          items: [{ topic_id: t2.id, photo_id: slot2.photo_id }],
        });
      }),
    );

    expect(commit2.validation?.status).toBe("passed");

    // 5. Organizer narrows competition window after upload -> revalidateCompetition flags topic 2.
    await competitions.run((s) =>
      s.update(owner, competition.id, {
        opens_at: new Date("2026-07-13T08:00:00.000Z"),
        closes_at: closesAt,
      }),
    );

    const afterWindowChange = await participants.run((s) => s.get(owner, participant.id));

    expect(afterWindowChange.validation_status).toBe("flagged");
    expect(afterWindowChange.validation_flag_count).toBe(1);

    const filteredList = await participants.run((s) =>
      s.list(owner, { competition_id: competition.id, validation_status: "flagged" }),
    );

    expect(filteredList.items).toHaveLength(1);
    expect(filteredList.validation_statuses.flagged).toBe(1);
  }));

test("rerunCompetition revalidates multiple participants in bulk while preserving overrules and skipping deleted participants", () =>
  rolledBack(async (tx) => {
    const owner = await createUser(tx, "Owner");
    const orgId = await createOrganization(tx, owner);
    const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);
    const topics = runner(tx, TopicsService, TopicsService.layer);
    const live = runner(tx, LiveService, LiveService.layer.pipe(Layer.provide(ParticipantsService.layer)));
    const participantsService = runner(tx, ParticipantsService, ParticipantsService.layer);
    const harness = makeHarness(tx);

    const competition = await competitions.run((s) =>
      s.create(owner, { organization_id: orgId, name: "Bulk Revalidate", time_zone: "Europe/Stockholm" }),
    );

    const topic = await topics.run((s) => s.create(owner, competition.id, "Light"));
    const opensAt = new Date("2026-07-12T08:00:00.000Z");
    const closesAt = new Date("2099-07-12T20:00:00.000Z");

    await competitions.run((s) =>
      s.update(owner, competition.id, {
        opens_at: opensAt,
        closes_at: closesAt,
        validation_rules: [
          { rule: "within_timeframe", enabled: true, severity: "warning", grace_minutes: 10 },
          { rule: "missing_exif", enabled: true, severity: "warning" },
        ],
      }),
    );

    await competitions.run((s) => s.publish(owner, competition.id));

    const register = (firstName: string, email: string) =>
      live.run((s) => s.register(null, competition.id, { first_name: firstName, last_name: "Test", email }));

    const pOverruled = await register("Overruled", "overruled@blikka.test");
    const pFlagged = await register("Flagged", "flagged@blikka.test");
    const pEmpty = await register("Empty", "empty@blikka.test");
    const pDeleted = await register("Deleted", "deleted@blikka.test");

    const uploadPhoto = async (participantId: string, guestToken: string, bytes: Uint8Array) => {
      const caller = { user: null, guestTokens: [guestToken] };

      const prepared = await harness.run((uploads) =>
        uploads.prepare(caller, {
          participant_id: participantId,
          items: [{ topic_id: topic.id, content_type: "image/jpeg", byte_size: bytes.byteLength }],
        }),
      );

      const slot = prepared.items[0]!;

      await harness.run((uploads, storage) =>
        Effect.gen(function* () {
          yield* storage.put(photoObjectKey(competition.id, participantId, slot.photo_id), bytes, {
            contentType: "image/jpeg",
          });

          return yield* uploads.commit(caller, {
            participant_id: participantId,
            items: [{ topic_id: topic.id, photo_id: slot.photo_id }],
          });
        }),
      );
    };

    await uploadPhoto(pOverruled.participant.id, pOverruled.guest_token!, MINIMAL_JPEG_NO_EXIF);
    await uploadPhoto(pFlagged.participant.id, pFlagged.guest_token!, buildTestJpegWithExif());
    await uploadPhoto(pDeleted.participant.id, pDeleted.guest_token!, MINIMAL_JPEG_NO_EXIF);

    // Overrule pOverruled's missing_exif finding.
    const overruledBefore = await harness.run((_u, _s, validations) =>
      validations.getParticipant(owner, pOverruled.participant.id),
    );

    await harness.run((_u, _s, validations) =>
      validations.overruleFinding(owner, overruledBefore.findings[0]!.id, true),
    );

    // Soft-delete pDeleted.
    await participantsService.run((s) => s.remove(owner, pDeleted.participant.id));

    // Narrow the competition window so pFlagged's EXIF timestamp falls outside, then rerun.
    await competitions.run((s) =>
      s.update(owner, competition.id, {
        opens_at: new Date("2026-07-13T08:00:00.000Z"),
        closes_at: closesAt,
      }),
    );

    const rerun = await harness.run((_u, _s, validations) => validations.rerunCompetition(owner, competition.id));
    expect(rerun.revalidated).toBe(3);

    const afterOverruled = await participantsService.run((s) => s.get(owner, pOverruled.participant.id));
    const afterFlagged = await participantsService.run((s) => s.get(owner, pFlagged.participant.id));
    const afterEmpty = await participantsService.run((s) => s.get(owner, pEmpty.participant.id));

    expect(afterOverruled.validation_status).toBe("passed");
    expect(afterOverruled.validation_flag_count).toBe(0);
    expect(afterFlagged.validation_status).toBe("flagged");
    expect(afterFlagged.validation_flag_count).toBe(1);
    expect(afterEmpty.validation_status).toBe("none");
    expect(afterEmpty.validation_flag_count).toBe(0);
  }));
