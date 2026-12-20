import { expect, test } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { CompetitionRepo } from "../competitions/CompetitionRepo.ts";
import { CompetitionsService } from "../competitions/service.ts";
import { Db } from "../db/Db.ts";
import { createOrganization, createUser, rolledBack, type Tx } from "../db/testDb.ts";
import { Email } from "../email/Email.ts";
import { LiveService } from "../live/service.ts";
import { ImageTransformer } from "../media/ImageTransformer.ts";
import { MediaService } from "../media/service.ts";
import { ParticipantRepo } from "../participants/ParticipantRepo.ts";
import { ProgressService } from "../participants/ProgressService.ts";
import { ParticipantsService } from "../participants/service.ts";
import { PermissionsService } from "../permissions/service.ts";
import { Storage } from "../storage/Storage.ts";
import { TopicRepo } from "../topics/TopicRepo.ts";
import { TopicsService } from "../topics/service.ts";
import { ValidationsService } from "../validations/service.ts";
import { SponsorRepo } from "./SponsorRepo.ts";
import { sponsorLogoObjectKey, SponsorsService } from "./service.ts";

const SAFE_SVG = new TextEncoder().encode(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 32"><text x="0" y="24">FUJIFILM</text></svg>`,
);

const UNSAFE_SVG = new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`);

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

const makeHarness = (tx: Tx) => {
  const objects = new Map<
    string,
    {
      readonly bytes: Uint8Array;
      readonly etag: string;
      readonly contentType: string | undefined;
      readonly uploaded: Date;
    }
  >();

  const storageLayer = Layer.succeed(
    Storage,
    Storage.of({
      presignPut: (options) => Effect.succeed(`http://storage.test/put/${encodeURIComponent(options.key)}`),
      presignGet: (options) => Effect.succeed(`http://storage.test/get/${encodeURIComponent(options.key)}`),
      head: (key) =>
        Effect.sync(() => {
          const entry = objects.get(key);

          if (entry === undefined) {
            return null;
          }

          return {
            key,
            size: entry.bytes.byteLength,
            etag: entry.etag,
            contentType: entry.contentType,
            uploaded: entry.uploaded,
          };
        }),
      get: (key) =>
        Effect.sync(() => {
          const entry = objects.get(key);

          return entry === undefined ? null : entry.bytes.slice();
        }),
      getRange: () => Effect.succeed(null),
      put: (key, body, options) =>
        Effect.sync(() => {
          const bytes = body.slice();
          const etag = `etag-${bytes.byteLength}-${crypto.randomUUID().slice(0, 8)}`;
          const uploaded = new Date();
          objects.set(key, { bytes, etag, contentType: options?.contentType, uploaded });

          return { key, size: bytes.byteLength, etag, contentType: options?.contentType, uploaded };
        }),
      remove: (keys) =>
        Effect.sync(() => {
          for (const key of keys) {
            objects.delete(key);
          }
        }),
    }),
  );

  const sharedDeps = Layer.mergeAll(PermissionsService.layer, TopicRepo.layer);

  const mediaLayer = MediaService.layer({
    secret: "test-secret",
    baseUrl: "http://media.test",
  }).pipe(Layer.provide(Layer.mergeAll(storageLayer, ImageTransformer.passthrough)));

  const base = Layer.mergeAll(
    Email.memory(),
    sharedDeps,
    storageLayer,
    mediaLayer,
    CompetitionRepo.layer,
    ParticipantRepo.layer,
    ProgressService.layer,
    SponsorRepo.layer.pipe(Layer.provide(mediaLayer)),
    ValidationsService.layer.pipe(Layer.provide(sharedDeps)),
  );

  const services = Layer.mergeAll(
    SponsorsService.layer,
    CompetitionsService.layer,
    TopicsService.layer,
    LiveService.layer.pipe(Layer.provide(ParticipantsService.layer)),
  ).pipe(Layer.provideMerge(base), Layer.provide(Db.fromClient(tx)));

  const run = <A, E>(
    fn: (deps: {
      readonly sponsors: SponsorsService["Service"];
      readonly competitions: CompetitionsService["Service"];
      readonly topics: TopicsService["Service"];
      readonly live: LiveService["Service"];
      readonly storage: Storage["Service"];
    }) => Effect.Effect<A, E>,
  ) =>
    Effect.runPromise(
      Effect.gen(function* () {
        const sponsors = yield* SponsorsService;
        const competitions = yield* CompetitionsService;
        const topics = yield* TopicsService;
        const live = yield* LiveService;
        const storage = yield* Storage;

        return yield* fn({ sponsors, competitions, topics, live, storage });
      }).pipe(Effect.provide(services)),
    );

  const fails = <A, E extends Record<"_tag", string>>(
    fn: (deps: {
      readonly sponsors: SponsorsService["Service"];
      readonly competitions: CompetitionsService["Service"];
      readonly topics: TopicsService["Service"];
      readonly live: LiveService["Service"];
      readonly storage: Storage["Service"];
    }) => Effect.Effect<A, E>,
  ) => run((deps) => Effect.flip(fn(deps))).then((error) => error._tag);

  return { run, fails };
};

test("organization sponsor library supports CRUD, light/dark logos, and outsider isolation", () =>
  rolledBack(async (tx) => {
    const owner = await createUser(tx, "Owner");
    const stranger = await createUser(tx, "Stranger");
    const orgId = await createOrganization(tx, owner, "Stockholm Fotomaraton");
    const { run, fails } = makeHarness(tx);

    const created = await run(({ sponsors }) =>
      sponsors.create(owner, {
        organization_id: orgId,
        name: "Fujifilm Nordic",
        website_url: "https://fujifilm.com",
      }),
    );

    expect(created.name).toBe("Fujifilm Nordic");
    expect(created.logo_url).toBeNull();
    expect(created.dark_logo_url).toBeNull();

    // Outsider cannot see or mutate the sponsor.
    expect((await run(({ sponsors }) => sponsors.list(stranger, { organization_id: orgId }))).items).toEqual([]);
    expect(await fails(({ sponsors }) => sponsors.get(stranger, created.id))).toBe("SponsorNotFound");
    expect(await fails(({ sponsors }) => sponsors.update(stranger, created.id, { name: "Nope" }))).toBe(
      "SponsorNotFound",
    );

    // Prepare & commit a light SVG logo and dark PNG logo.
    const lightPrep = await run(({ sponsors }) =>
      sponsors.prepareLogo(owner, created.id, { variant: "light", content_type: "image/svg+xml" }),
    );

    const lightKey = sponsorLogoObjectKey(orgId, created.id, lightPrep.asset_id);

    // Upload with a mismatched MIME type so commitLogo normalizes Content-Type and records the new ETag.
    const initialUpload = await run(({ storage }) =>
      storage.put(lightKey, SAFE_SVG, { contentType: "application/octet-stream" }),
    );

    const withLight = await run(({ sponsors }) =>
      sponsors.commitLogo(owner, created.id, { variant: "light", asset_id: lightPrep.asset_id }),
    );

    expect(withLight.logo_url).toBe(`http://media.test/media/sponsor/${lightKey}`);
    expect(withLight.logo_content_type).toBe("image/svg+xml");

    const normalizedHead = await run(({ storage }) => storage.head(lightKey));
    expect(normalizedHead?.contentType).toBe("image/svg+xml");
    expect(normalizedHead?.etag).not.toBe(initialUpload.etag);

    // Unsafe SVG is rejected and removed from storage.
    const unsafePrep = await run(({ sponsors }) =>
      sponsors.prepareLogo(owner, created.id, { variant: "dark", content_type: "image/svg+xml" }),
    );

    const unsafeKey = sponsorLogoObjectKey(orgId, created.id, unsafePrep.asset_id);
    await run(({ storage }) => storage.put(unsafeKey, UNSAFE_SVG, { contentType: "image/svg+xml" }));

    expect(
      await fails(({ sponsors }) =>
        sponsors.commitLogo(owner, created.id, { variant: "dark", asset_id: unsafePrep.asset_id }),
      ),
    ).toBe("SponsorLogoUnsupported");

    expect(await run(({ storage }) => storage.head(unsafeKey))).toBeNull();

    // Valid dark PNG logo commits cleanly, then removing light logo clears it and deletes the R2 object.
    const darkPrep = await run(({ sponsors }) =>
      sponsors.prepareLogo(owner, created.id, { variant: "dark", content_type: "image/png" }),
    );

    const darkKey = sponsorLogoObjectKey(orgId, created.id, darkPrep.asset_id);
    await run(({ storage }) => storage.put(darkKey, PNG_BYTES, { contentType: "image/png" }));

    const withDark = await run(({ sponsors }) =>
      sponsors.commitLogo(owner, created.id, { variant: "dark", asset_id: darkPrep.asset_id }),
    );

    expect(withDark.dark_logo_url).toBe(`http://media.test/media/sponsor/${darkKey}`);
    expect(withDark.dark_logo_content_type).toBe("image/png");

    await run(({ storage }) =>
      storage.put(`variants/sponsor-png/${lightKey}.png`, PNG_BYTES, { contentType: "image/png" }),
    );

    const lightRemoved = await run(({ sponsors }) => sponsors.removeLogo(owner, created.id, "light"));
    expect(lightRemoved.logo_url).toBeNull();
    expect(await run(({ storage }) => storage.head(lightKey))).toBeNull();
    expect(await run(({ storage }) => storage.head(`variants/sponsor-png/${lightKey}.png`))).toBeNull();
  }));

test("attaches org sponsors to events, supports per-topic sponsors without leaking locked topics, and cleans up on delete", () =>
  rolledBack(async (tx) => {
    const owner = await createUser(tx, "Owner");
    const orgId = await createOrganization(tx, owner, "Photo Org");
    const otherOrgId = await createOrganization(tx, owner, "Other Org");
    const { run, fails } = makeHarness(tx);

    const competition = await run(({ competitions }) =>
      competitions.create(owner, {
        organization_id: orgId,
        name: `Event ${crypto.randomUUID()}`,
        time_zone: "Europe/Stockholm",
      }),
    );

    const fuji = await run(({ sponsors }) =>
      sponsors.create(owner, { organization_id: orgId, name: "Fujifilm", website_url: "https://fujifilm.com" }),
    );

    const scandinavian = await run(({ sponsors }) =>
      sponsors.create(owner, { organization_id: orgId, name: "Scandinavian Photo" }),
    );

    const foreignSponsor = await run(({ sponsors }) =>
      sponsors.create(owner, { organization_id: otherOrgId, name: "Foreign Brand" }),
    );

    // Cross-org sponsor cannot be attached to this competition.
    expect(
      await fails(({ sponsors }) =>
        sponsors.attachToCompetition(owner, {
          competition_id: competition.id,
          sponsor_id: foreignSponsor.id,
        }),
      ),
    ).toBe("SponsorNotFound");

    const first = await run(({ sponsors }) =>
      sponsors.attachToCompetition(owner, {
        competition_id: competition.id,
        sponsor_id: fuji.id,
        label: "Main partner",
        featured: true,
      }),
    );

    const second = await run(({ sponsors }) =>
      sponsors.attachToCompetition(owner, {
        competition_id: competition.id,
        sponsor_id: scandinavian.id,
        show_on_welcome: false,
      }),
    );

    expect(first.position).toBe(1);
    expect(second.position).toBe(2);

    // Duplicate attachment is rejected.
    expect(
      await fails(({ sponsors }) =>
        sponsors.attachToCompetition(owner, {
          competition_id: competition.id,
          sponsor_id: fuji.id,
        }),
      ),
    ).toBe("SponsorAlreadyAttached");

    // Reordering swaps positions cleanly.
    await run(({ sponsors }) => sponsors.updateAttachment(owner, second.id, { position: 1 }));

    const ordered = await run(({ sponsors }) => sponsors.listForCompetition(owner, { competition_id: competition.id }));

    expect(ordered.items.map((item) => `${item.position}:${item.sponsor.name}`)).toEqual([
      "1:Scandinavian Photo",
      "2:Fujifilm",
    ]);

    // Per-topic sponsorship: Topic 1 open with sponsor, Topic 2 locked (sequence) with sponsor.
    const topic1 = await run(({ topics }) => topics.create(owner, competition.id, "Reflections"));
    const topic2 = await run(({ topics }) => topics.create(owner, competition.id, "Shadows"));

    await run(({ topics }) => topics.update(owner, topic1.id, { sponsor_id: fuji.id }));
    await run(({ topics }) => topics.update(owner, topic2.id, { sponsor_id: scandinavian.id }));

    // Cross-org topic sponsor rejected.
    expect(await fails(({ topics }) => topics.update(owner, topic1.id, { sponsor_id: foreignSponsor.id }))).toBe(
      "SponsorNotFound",
    );

    await run(({ competitions }) =>
      competitions.update(owner, competition.id, {
        topics_in_sequence: true,
        opens_at: new Date(Date.now() - 60_000),
        closes_at: new Date(Date.now() + 3_600_000),
      }),
    );

    await run(({ competitions }) => competitions.publish(owner, competition.id));

    // Live competition exposes attached sponsors with surface flags.
    const liveComp = await run(({ live }) => live.getPublished(competition.slug));
    expect(liveComp.sponsors.map((s) => `${s.name}:${s.show_on_welcome}`)).toEqual([
      "Scandinavian Photo:false",
      "Fujifilm:true",
    ]);

    // Participant sees sponsor on unlocked topic 1, but NOT on locked topic 2!
    const reg = await run(({ live }) =>
      live.register(null, competition.id, {
        first_name: "Ada",
        last_name: "Lovelace",
        email: "ada@example.com",
      }),
    );

    const liveTopics = await run(({ live }) =>
      live.listTopics({ user: null, guestTokens: [reg.guest_token!] }, reg.participant.id),
    );

    expect(liveTopics.items[0]!.status).toBe("open");
    expect(liveTopics.items[0]!.sponsor?.name).toBe("Fujifilm");
    expect(liveTopics.items[1]!.status).toBe("locked");
    expect(liveTopics.items[1]!.name).toBeNull();
    expect(liveTopics.items[1]!.sponsor).toBeNull();

    // Deleting an org sponsor detaches it from competitions and clears topic references.
    await run(({ sponsors }) => sponsors.remove(owner, fuji.id));

    const afterDeleteAttachments = await run(({ sponsors }) =>
      sponsors.listForCompetition(owner, { competition_id: competition.id }),
    );

    expect(afterDeleteAttachments.items.map((item) => `${item.position}:${item.sponsor.name}`)).toEqual([
      "1:Scandinavian Photo",
    ]);

    const afterDeleteTopic1 = await run(({ topics }) => topics.get(owner, topic1.id));
    expect(afterDeleteTopic1.sponsor_id).toBeNull();
  }));
