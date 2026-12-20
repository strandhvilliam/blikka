import { expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { ReferenceDigits, ReferencePrefix } from "../competitions/schemas.ts";
import { CompetitionsService } from "../competitions/service.ts";
import * as model from "../db/model.ts";
import { createOrganization, createUser, rolledBack, runner, type Tx } from "../db/testDb.ts";
import { Email, type EmailMessage } from "../email/Email.ts";
import { LiveService } from "../live/service.ts";
import { ImageTransformer } from "../media/ImageTransformer.ts";
import { MediaService } from "../media/service.ts";
import { Storage } from "../storage/Storage.ts";
import { SubmissionsService } from "../submissions/service.ts";
import type { ParticipantListQuery } from "./schemas.ts";
import { ParticipantsService } from "./service.ts";

const setup = async (tx: Tx) => {
  const owner = await createUser(tx, "Owner");
  const organizationId = await createOrganization(tx, owner);
  const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);

  const { id: competitionId } = await competitions.run((c) =>
    c.create(owner, {
      organization_id: organizationId,
      name: `Marathon ${crypto.randomUUID()}`,
      time_zone: "Europe/Stockholm",
    }),
  );

  await tx.insert(model.topics).values({ competitionId, name: "Open", position: 1 });

  await competitions.run((c) => c.publish(owner, competitionId));
  const registering = runner(tx, LiveService, LiveService.layer.pipe(Layer.provide(ParticipantsService.layer)));

  return { ...runner(tx, ParticipantsService, ParticipantsService.layer), registering, owner, competitionId };
};

test("organizers list their competitions' participants; outsiders get none", () =>
  rolledBack(async (tx) => {
    const { run, registering, owner, competitionId } = await setup(tx);
    await registering.run((e) =>
      e.register(null, competitionId, { first_name: "Ada", last_name: "Test", email: "ada@example.com" }),
    );
    const [participant] = (await run((p) => p.list(owner, { competition_id: competitionId }))).items;
    expect(participant).toMatchObject({ first_name: "Ada", signed_in: false });
    const stranger = await createUser(tx, "Stranger");
    expect((await run((p) => p.list(stranger, { competition_id: competitionId }))).items).toEqual([]);
    const [row] = await tx.select().from(model.participants).where(eq(model.participants.competitionId, competitionId));
    expect(row!.guestTokenHash).toHaveLength(64);
    expect(participant).not.toHaveProperty("guestTokenHash");
  }));

test("organizers see what each participant submitted, and a deleted participant is gone for everyone until they register again", () =>
  rolledBack(async (tx) => {
    const { run, fails, registering, owner, competitionId } = await setup(tx);
    const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);
    const storageLayer = Storage.memory();

    const mediaLayer = MediaService.layer({
      secret: "test-media-signing-secret-at-least-32-chars",
      baseUrl: "https://api.blikka.test",
    }).pipe(Layer.provide(Layer.mergeAll(storageLayer, ImageTransformer.passthrough)));

    const submissions = runner(
      tx,
      SubmissionsService,
      SubmissionsService.layer.pipe(Layer.provide(Layer.mergeAll(storageLayer, mediaLayer))),
    );

    await competitions.run((c) => c.update(owner, competitionId, { opens_at: new Date(Date.now() - 1000) }));

    const ada = await registering.run((e) =>
      e.register(null, competitionId, { first_name: "Ada", last_name: "Test", email: "ada@example.com" }),
    );

    const asAda = { user: null, guestTokens: ada.guest_token ? [ada.guest_token] : [] };
    const [topic] = (await registering.run((e) => e.listTopics(asAda, ada.participant.id))).items;

    expect((await run((p) => p.list(owner, { competition_id: competitionId }))).items).toMatchObject([
      {
        first_name: "Ada",
        last_name: "Test",
        submissions: 0,
        topics: ["open"],
        open_until: null,
        last_submitted_at: null,
      },
    ]);

    const submission = await registering.run((e) => e.submit(asAda, ada.participant.id, topic!.id));

    expect(await run((p) => p.get(owner, ada.participant.id))).toMatchObject({
      first_name: "Ada",
      last_name: "Test",
      submissions: 1,
      topics: ["done"],
      last_submitted_at: submission.created_at,
    });
    expect((await submissions.run((s) => s.list(owner, { participant_id: ada.participant.id }))).items).toMatchObject([
      { topic_id: topic!.id },
    ]);

    const stranger = await createUser(tx, "Stranger");
    expect(await fails((p) => p.get(stranger, ada.participant.id))).toBe("ParticipantNotFound");
    expect(await fails((p) => p.remove(stranger, ada.participant.id))).toBe("ParticipantNotFound");
    expect((await submissions.run((s) => s.list(stranger, { participant_id: ada.participant.id }))).items).toEqual([]);

    await run((p) => p.remove(owner, ada.participant.id));
    expect((await run((p) => p.list(owner, { competition_id: competitionId }))).items).toEqual([]);
    expect(await fails((p) => p.get(owner, ada.participant.id))).toBe("ParticipantNotFound");
    expect((await submissions.run((s) => s.list(owner, { participant_id: ada.participant.id }))).items).toEqual([]);
    expect(await registering.fails((e) => e.requireParticipantOwner(asAda, ada.participant.id))).toBe(
      "ParticipantNotFound",
    );

    const again = await registering.run((e) =>
      e.register(null, competitionId, { first_name: "Ada", last_name: "Test", email: "ada@example.com" }),
    );

    expect(again.participant.id).not.toBe(ada.participant.id);
    expect(await run((p) => p.get(owner, again.participant.id))).toMatchObject({ submissions: 0 });
  }));

test("a signed-in user whose participant was deleted gets a new one, and signing in claims nothing deleted", () =>
  rolledBack(async (tx) => {
    const { run, registering, owner, competitionId } = await setup(tx);
    const user = await createUser(tx, "Grace");
    const first = await registering.run((e) => e.register(user, competitionId, {}));
    await run((p) => p.remove(owner, first.participant.id));
    const second = await registering.run((e) => e.register(user, competitionId, {}));
    expect(second.participant.id).not.toBe(first.participant.id);

    const guest = await registering.run((e) =>
      e.register(null, competitionId, { first_name: "Ada", last_name: "Test", email: "ada@example.com" }),
    );

    await run((p) => p.remove(owner, guest.participant.id));
    const ada = await createUser(tx, "Ada");
    await tx.update(model.user).set({ email: "ada@example.com" }).where(eq(model.user.id, ada.id));
    await run((p) => p.claimGuestParticipants(ada.id));
    const [row] = await tx.select().from(model.participants).where(eq(model.participants.id, guest.participant.id));
    expect(row!.userId).toBeNull();
  }));

test("an organizer changes a participant's number; a live participant's number is taken, a removed one's is free", () =>
  rolledBack(async (tx) => {
    const { run, fails, registering, owner, competitionId } = await setup(tx);

    const register = (name: string) =>
      registering
        .run((e) =>
          e.register(null, competitionId, { first_name: name, last_name: "Test", email: `${name}@example.com` }),
        )
        .then((registered) => registered.participant);

    const [ada, bo, cy] = [await register("ada"), await register("bo"), await register("cy")];

    expect(await run((p) => p.update(owner, ada.id, { reference: 500 }))).toMatchObject({ reference: 500 });
    expect(await run((p) => p.update(owner, ada.id, { reference: 500 }))).toMatchObject({ reference: 500 });
    expect(await fails((p) => p.update(owner, bo.id, { reference: 500 }))).toBe("ReferenceTaken");

    await run((p) => p.remove(owner, cy.id));
    expect(await run((p) => p.update(owner, bo.id, { reference: cy.reference }))).toMatchObject({ reference: 3 });

    expect((await register("dee")).reference).toBe(501);

    const stranger = await createUser(tx, "Stranger");
    expect(await fails((p) => p.update(stranger, ada.id, { reference: 7 }))).toBe("ParticipantNotFound");
  }));

test("an event's number prefix (1 to 5 capital letters) and padding (3, 4 or 5 digits) are set with the event", () =>
  rolledBack(async (tx) => {
    const { owner, competitionId } = await setup(tx);
    const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);

    const prefix = (reference_prefix: string | null) =>
      competitions.run((c) => c.update(owner, competitionId, { reference_prefix }));

    expect(await prefix("SW")).toMatchObject({ reference_prefix: "SW" });
    expect(await prefix(null)).toMatchObject({ reference_prefix: null });
    expect(await competitions.run((c) => c.update(owner, competitionId, { reference_digits: 4 }))).toMatchObject({
      reference_digits: 4,
    });
    expect(Schema.decodeOption(ReferencePrefix)("sw")._tag).toBe("None");
    expect(Schema.decodeOption(ReferencePrefix)("SWEDEN")._tag).toBe("None");
    expect(Schema.decodeUnknownOption(ReferenceDigits)(6)._tag).toBe("None");
  }));

test("an organizer adds someone in advance: not registered yet, the next number unless given, and a draft can still be unpublished", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, competitionId } = await setup(tx);
    const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);

    const add = (name: string, reference?: number) => ({
      competition_id: competitionId,
      first_name: name,
      last_name: "Test",
      email: `${name}@x.test`,
      reference,
    });

    const ada = await run((p) => p.create(owner, add("ada")));
    expect(ada).toMatchObject({ first_name: "ada", reference: 1, registered_at: null, signed_in: false });
    expect(await run((p) => p.create(owner, add("bo", 40)))).toMatchObject({ reference: 40 });
    expect(await fails((p) => p.create(owner, add("ada")))).toBe("AlreadyRegistered");
    expect(await fails((p) => p.create(owner, add("cy", 40)))).toBe("ReferenceTaken");

    const stranger = await createUser(tx, "Stranger");
    expect(await fails((p) => p.create(stranger, add("eve")))).toBe("CompetitionNotFound");

    expect(await competitions.run((c) => c.unpublish(owner, competitionId))).toMatchObject({
      published_at: null,
    });

    await competitions.run((c) => c.update(owner, competitionId, { reference_mode: "typed" }));
    expect(await fails((p) => p.create(owner, add("dee")))).toBe("ReferenceRequired");
    expect(await run((p) => p.create(owner, add("dee", 7)))).toMatchObject({ reference: 7 });
  }));

test("the list pages, searches and filters an event's participants, and counts statuses in the class picked", () =>
  rolledBack(async (tx) => {
    const { run, registering, owner, competitionId } = await setup(tx);

    for (const name of ["ada", "bo", "cy"]) {
      await registering.run((e) =>
        e.register(null, competitionId, { first_name: name, last_name: "Test", email: `${name}@x.test` }),
      );
    }

    const [juniors] = await tx
      .insert(model.classes)
      .values({ competitionId, name: "Juniors", firstPosition: 1, topicCount: 1 })
      .returning();

    await run((p) =>
      p.create(owner, {
        competition_id: competitionId,
        first_name: "Added",
        last_name: "Test",
        email: "added@x.test",
        class_id: juniors!.id,
      }),
    );

    const list = (query: Omit<ParticipantListQuery, "competition_id"> = {}) =>
      run((p) => p.list(owner, { competition_id: competitionId, ...query }));

    const names = (query: Omit<ParticipantListQuery, "competition_id">) =>
      list(query).then((found) => found.items.map((participant) => participant.first_name));

    expect(await list({ limit: 2, page: 2 })).toMatchObject({
      items: [{ first_name: "cy" }, { first_name: "Added", status: "not_registered" }],
      pagination: { total_count: 4, max_page: 2 },
      statuses: { not_registered: 1, not_started: 3, working: 0, finished: 0 },
    });

    expect(await names({ sorting: "-reference" })).toEqual(["Added", "cy", "bo", "ada"]);
    expect(await names({ query: "BO" })).toEqual(["bo"]);
    expect(await names({ query: "3" })).toEqual(["cy"]);
    expect(await names({ status: "not_registered" })).toEqual(["Added"]);
    expect(await names({ class_id: "none" })).toEqual(["ada", "bo", "cy"]);

    expect(await list({ class_id: juniors!.id, status: "not_started" })).toMatchObject({
      items: [],
      pagination: { total_count: 0, max_page: 0 },
      statuses: { not_registered: 1, not_started: 0 },
    });
  }));

test("on the day, each submission records progress, so status counts, filters and sorts in SQL, and closing the event finishes everyone", () =>
  rolledBack(async (tx) => {
    const { run, registering, owner, competitionId } = await setup(tx);
    const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);
    await tx.insert(model.topics).values({ competitionId, name: "Second", position: 2 });
    await competitions.run((c) => c.update(owner, competitionId, { opens_at: new Date(Date.now() - 60_000) }));

    const register = async (name: string) => {
      const { participant, guest_token } = await registering.run((e) =>
        e.register(null, competitionId, { first_name: name, last_name: "Test", email: `${name}@x.test` }),
      );

      const caller = { user: null, guestTokens: guest_token ? [guest_token] : [] };
      const topics = (await registering.run((e) => e.listTopics(caller, participant.id))).items;

      return async (count: number) => {
        for (const topic of topics.slice(0, count)) {
          await registering.run((e) => e.submit(caller, participant.id, topic.id));
        }
      };
    };

    const [ada, bo] = [await register("ada"), await register("bo"), await register("cy")];
    await ada(2);
    await bo(1);

    const list = (query: Omit<ParticipantListQuery, "competition_id"> = {}) =>
      run((p) => p.list(owner, { competition_id: competitionId, ...query }));

    const names = (query: Omit<ParticipantListQuery, "competition_id">) =>
      list(query).then((found) => found.items.map((participant) => participant.first_name));

    expect(await list()).toMatchObject({
      items: [
        { first_name: "ada", status: "finished", topics: ["done", "done"] },
        { first_name: "bo", status: "working", topics: ["done", "open"] },
        { first_name: "cy", status: "not_started", topics: ["open", "open"] },
      ],
      statuses: { not_started: 1, working: 1, finished: 1 },
    });

    expect(await names({ status: "working" })).toEqual(["bo"]);
    expect(await names({ sorting: "topics" })).toEqual(["cy", "bo", "ada"]);
    expect(await names({ sorting: "-topics" })).toEqual(["ada", "bo", "cy"]);

    await competitions.run((c) => c.update(owner, competitionId, { closes_at: new Date(Date.now() - 1000) }));
    expect((await list()).statuses).toMatchObject({ not_started: 1, working: 0, finished: 2 });

    const [row] = await tx
      .select()
      .from(model.participants)
      .where(and(eq(model.participants.competitionId, competitionId), eq(model.participants.firstName, "ada")));

    expect(row).toMatchObject({ submissionCount: 2 });
    expect(row!.lastSubmittedAt).toBeInstanceOf(Date);
  }));

test("the list sorts by last name and finds someone by it", () =>
  rolledBack(async (tx) => {
    const { run, registering, owner, competitionId } = await setup(tx);

    for (const [first_name, last_name] of [
      ["Ada", "Zorn"],
      ["Bo", "Abel"],
      ["Cy", "Mild"],
    ] as const) {
      await registering.run((e) =>
        e.register(null, competitionId, { first_name, last_name, email: `${first_name}@x.test` }),
      );
    }

    const names = (query: Omit<ParticipantListQuery, "competition_id">) =>
      run((p) => p.list(owner, { competition_id: competitionId, ...query })).then((found) =>
        found.items.map((participant) => `${participant.first_name} ${participant.last_name}`),
      );

    expect(await names({ sorting: "name" })).toEqual(["Bo Abel", "Cy Mild", "Ada Zorn"]);
    expect(await names({ sorting: "-name" })).toEqual(["Ada Zorn", "Cy Mild", "Bo Abel"]);
    expect(await names({ query: "abel" })).toEqual(["Bo Abel"]);
    expect(await names({ query: "cy mild" })).toEqual(["Cy Mild"]);
  }));

test("organizers can save, update, and clear an internal team note without exposing it to participants", () =>
  rolledBack(async (tx) => {
    const { run, fails, registering, owner, competitionId } = await setup(tx);

    const ada = await registering.run((e) =>
      e.register(null, competitionId, { first_name: "Ada", last_name: "Test", email: "ada@example.com" }),
    );

    expect(ada.participant).not.toHaveProperty("note");

    const initial = await run((p) => p.get(owner, ada.participant.id));
    expect(initial).toMatchObject({ note: "", note_updated_at: null, note_updated_by: null });

    const saved = await run((p) => p.update(owner, ada.participant.id, { note: "Lost their card, gave a new one" }));
    expect(saved).toMatchObject({
      reference: initial.reference,
      note: "Lost their card, gave a new one",
      note_updated_by: owner.name,
    });
    expect(saved.note_updated_at).toBeInstanceOf(Date);

    // Updating the reference preserves the existing note, and list returns it too.
    const renumbered = await run((p) => p.update(owner, ada.participant.id, { reference: 42 }));
    expect(renumbered).toMatchObject({ reference: 42, note: "Lost their card, gave a new one" });

    const listed = await run((p) => p.list(owner, { competition_id: competitionId }));
    expect(listed.items[0]).toMatchObject({ note: "Lost their card, gave a new one", note_updated_by: owner.name });

    // Outsiders cannot edit notes.
    const stranger = await createUser(tx, "Stranger");
    expect(await fails((p) => p.update(stranger, ada.participant.id, { note: "Nope" }))).toBe("ParticipantNotFound");

    // Clearing the note resets attribution.
    const cleared = await run((p) => p.update(owner, ada.participant.id, { note: "" }));
    expect(cleared).toMatchObject({ note: "", note_updated_at: null, note_updated_by: null });
  }));

test("resending a guest link rotates the token, emails a redeemable link, and rejects signed-in or unregistered rows", () =>
  rolledBack(async (tx) => {
    const owner = await createUser(tx, "Owner");
    const organizationId = await createOrganization(tx, owner);
    const sent: Array<EmailMessage> = [];
    const emailLayer = Email.memory({ sent });
    const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);

    const competition = await competitions.run((c) =>
      c.create(owner, {
        organization_id: organizationId,
        name: `Guest Link ${crypto.randomUUID()}`,
        time_zone: "Europe/Stockholm",
      }),
    );

    await tx.insert(model.topics).values({ competitionId: competition.id, name: "Open", position: 1 });
    await competitions.run((c) => c.publish(owner, competition.id));

    const participantsLayer = ParticipantsService.layer.pipe(Layer.provide(emailLayer));
    const participantsSvc = runner(tx, ParticipantsService, participantsLayer);
    const liveSvc = runner(tx, LiveService, LiveService.layer.pipe(Layer.provide(participantsLayer)));

    const guest = await liveSvc.run((l) =>
      l.register(null, competition.id, { first_name: "Ada", last_name: "Guest", email: "ada@example.com" }),
    );

    await participantsSvc.run((p) => p.resendGuestLink(owner, guest.participant.id));

    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe("ada@example.com");
    const match = sent[0]!.text.match(/\/e\/([^/\s]+)\/guest\/(blikka_pgt_[A-Za-z0-9_-]+)/);
    expect(match).not.toBeNull();
    const [, slug, freshToken] = match!;
    expect(slug).toBe(competition.slug);
    expect(freshToken).not.toBe(guest.guest_token);

    // The previous guest token is revoked, and the fresh link redeems cleanly.
    expect(await liveSvc.fails((l) => l.redeemGuestLink(guest.guest_token!))).toBe("InvalidGuestLink");
    const redeemed = await liveSvc.run((l) => l.redeemGuestLink(freshToken!));
    expect(redeemed.competition_id).toBe(competition.id);
    expect(redeemed.competition_slug).toBe(competition.slug);
    expect(redeemed.participant.id).toBe(guest.participant.id);

    // Unregistered (pre-added) participants cannot receive a guest link.
    const preAdded = await participantsSvc.run((p) =>
      p.create(owner, {
        competition_id: competition.id,
        first_name: "Bo",
        last_name: "Advance",
        email: "bo@example.com",
      }),
    );

    expect(await participantsSvc.fails((p) => p.resendGuestLink(owner, preAdded.id))).toBe("ParticipantNotRegistered");

    // Signed-in participants cannot receive a guest link.
    const signedInUser = await createUser(tx, "Signed In");
    const signedIn = await liveSvc.run((l) => l.register(signedInUser, competition.id, {}));
    expect(await participantsSvc.fails((p) => p.resendGuestLink(owner, signedIn.participant.id))).toBe(
      "ParticipantSignedIn",
    );

    // Outsiders get 404.
    const stranger = await createUser(tx, "Stranger");
    expect(await participantsSvc.fails((p) => p.resendGuestLink(stranger, guest.participant.id))).toBe(
      "ParticipantNotFound",
    );
  }));
