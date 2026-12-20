import { expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import * as Layer from "effect/Layer";
import { CompetitionsService } from "../competitions/service.ts";
import * as model from "../db/model.ts";
import { createOrganization, createUser, rolledBack, runner, type Tx } from "../db/testDb.ts";
import { PLATFORM_TERMS_VERSION } from "../kit/terms.ts";
import { OrganizationsService } from "../organizations/service.ts";
import { ParticipantsService } from "../participants/service.ts";
import { TopicsService } from "../topics/service.ts";
import { LiveService } from "./service.ts";

const guest = (guestToken: string | null) => ({ user: null, guestTokens: guestToken ? [guestToken] : [] });
const signedIn = (user: Parameters<LiveService["Service"]["register"]>[0]) => ({ user, guestTokens: [] });

const termsAcceptedAt = async (tx: Tx, participantId: string) => {
  const [row] = await tx
    .select({ at: model.participants.termsAcceptedAt })
    .from(model.participants)
    .where(eq(model.participants.id, participantId));

  return row!.at;
};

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

  const publish = (published: boolean) =>
    published
      ? competitions.run((c) => c.publish(owner, competitionId))
      : competitions.run((c) => c.unpublish(owner, competitionId));

  await publish(true);
  const participants = runner(tx, ParticipantsService, ParticipantsService.layer);

  return {
    ...runner(tx, LiveService, LiveService.layer.pipe(Layer.provide(ParticipantsService.layer))),
    participants,
    competitions,
    publish,
    owner,
    competitionId,
  };
};

test("a guest registers with their details and owns the participant only through the token", () =>
  rolledBack(async (tx) => {
    const { run, fails, competitionId } = await setup(tx);

    const { participant, guest_token } = await run((p) =>
      p.register(null, competitionId, { first_name: "Ada", last_name: "Test", email: "Ada@Example.com" }),
    );

    expect(participant).toMatchObject({ first_name: "Ada", email: "ada@example.com" });
    expect(guest_token).toStartWith("blikka_pgt_");
    expect(await termsAcceptedAt(tx, participant.id)).toBeInstanceOf(Date);
    expect(await run((p) => p.requireParticipantOwner(guest(guest_token), participant.id))).toEqual(participant);
    expect((await run((p) => p.listOwn(guest(guest_token), { competition_id: competitionId }))).items).toEqual([
      participant,
    ]);
    expect(await fails((p) => p.requireParticipantOwner(guest("blikka_pgt_wrong"), participant.id))).toBe(
      "ParticipantNotFound",
    );
    expect(await fails((p) => p.requireParticipantOwner(guest(null), participant.id))).toBe("ParticipantNotFound");
  }));

test("a guest can't reuse an email or leave out their details", () =>
  rolledBack(async (tx) => {
    const { run, fails, competitionId } = await setup(tx);
    await run((p) =>
      p.register(null, competitionId, { first_name: "Ada", last_name: "Test", email: "ada@example.com" }),
    );
    expect(
      await fails((p) =>
        p.register(null, competitionId, { first_name: "Eve", last_name: "Test", email: "ADA@example.com" }),
      ),
    ).toBe("AlreadyRegistered");
    expect(await fails((p) => p.register(null, competitionId, { first_name: "Eve" }))).toBe("GuestDetailsRequired");
    expect(await fails((p) => p.register(null, competitionId, { first_name: "Eve", email: "eve@example.com" }))).toBe(
      "GuestDetailsRequired",
    );
  }));

test("a draft can't be registered for and looks like it doesn't exist; a closed one says so", () =>
  rolledBack(async (tx) => {
    const { fails, competitions, publish, owner, competitionId } = await setup(tx);
    const guest = { first_name: "Ada", last_name: "Test", email: "ada@example.com" };
    await publish(false);
    expect(await fails((p) => p.register(null, competitionId, guest))).toBe("CompetitionNotFound");
    await publish(true);
    await competitions.run((c) => c.update(owner, competitionId, { closes_at: new Date(Date.now() - 1000) }));
    expect(await fails((p) => p.register(null, competitionId, guest))).toBe("RegistrationClosed");
  }));

test("a signed-in user gets the same participant when registering again", () =>
  rolledBack(async (tx) => {
    const { run, competitionId } = await setup(tx);
    const user = await createUser(tx, "Grace");
    const first = await run((p) => p.register(user, competitionId, { first_name: "ignored", last_name: "Test" }));
    expect(first).toMatchObject({
      guest_token: null,
      participant: { first_name: "Grace", email: user.email.toLowerCase() },
    });
    expect(await termsAcceptedAt(tx, first.participant.id)).toBeInstanceOf(Date);
    expect((await run((p) => p.register(user, competitionId, {}))).participant.id).toBe(first.participant.id);
    expect(await run((p) => p.requireParticipantOwner(signedIn(user), first.participant.id))).toEqual(
      first.participant,
    );
  }));

test("each participant gets the next reference in its event, and a removed participant's number isn't handed out again", () =>
  rolledBack(async (tx) => {
    const { run, participants, owner, competitionId } = await setup(tx);

    const registerAs = (name: string) =>
      run((p) =>
        p.register(null, competitionId, { first_name: name, last_name: "Test", email: `${name}@example.com` }),
      ).then((e) => e.participant);

    const ada = await registerAs("ada");
    const user = await createUser(tx, "Grace");
    const grace = await run((p) => p.register(user, competitionId, {})).then((e) => e.participant);
    expect([ada.reference, grace.reference]).toEqual([1, 2]);

    await participants.run((p) => p.remove(owner, grace.id));
    expect((await registerAs("eve")).reference).toBe(3);

    const other = await setup(tx);
    expect(
      (
        await other.run((p) =>
          p.register(null, other.competitionId, { first_name: "Bo", last_name: "Test", email: "bo@example.com" }),
        )
      ).participant.reference,
    ).toBe(1);
  }));

test("signing in with a guest participant's verified email takes it over and cuts off the guest token", () =>
  rolledBack(async (tx) => {
    const { run, fails, competitionId } = await setup(tx);
    const user = await createUser(tx, "Grace");

    const registered = await run((p) =>
      p.register(null, competitionId, { first_name: "G", last_name: "Test", email: user.email }),
    );

    const { participant } = await run((p) => p.register(user, competitionId, {}));
    expect(participant).toMatchObject({ id: registered.participant.id, first_name: "Grace" });
    expect(await fails((p) => p.requireParticipantOwner(guest(registered.guest_token), participant.id))).toBe(
      "ParticipantNotFound",
    );
  }));

test("an unverified email doesn't take over a guest participant", () =>
  rolledBack(async (tx) => {
    const { run, fails, competitionId } = await setup(tx);
    const user = await createUser(tx, "Mallory", false);
    await run((p) => p.register(null, competitionId, { first_name: "G", last_name: "Test", email: user.email }));
    expect(await fails((p) => p.register(user, competitionId, {}))).toBe("AlreadyRegistered");
  }));

test("once someone has registered, the competition can't be unpublished", () =>
  rolledBack(async (tx) => {
    const { run, competitions, owner, competitionId } = await setup(tx);
    await run((p) =>
      p.register(null, competitionId, { first_name: "Ada", last_name: "Test", email: "ada@example.com" }),
    );
    expect(await competitions.fails((c) => c.unpublish(owner, competitionId))).toBe("CompetitionHasParticipants");
  }));

test("a signed-in participant sees every published event they joined, newest first, and nobody else's", () =>
  rolledBack(async (tx) => {
    const first = await setup(tx);
    const second = await setup(tx);
    const user = await createUser(tx, "Grace");
    const stranger = await createUser(tx, "Ada");

    await first.run((p) => p.register(user, first.competitionId, {}));
    await second.run((p) => p.register(user, second.competitionId, {}));
    await second.run((p) =>
      p.register(null, second.competitionId, { first_name: "Eve", last_name: "Test", email: "eve@example.com" }),
    );

    const events = (await first.run((p) => p.listEvents(signedIn(user)))).items;

    expect(events.map((event) => event.competition_id)).toEqual([second.competitionId, first.competitionId]);
    expect(events[0]?.submission_count).toBe(0);
    expect(
      events.every((event) => event.slug.length > 0 && event.name.length > 0 && event.organization.name.length > 0),
    ).toBe(true);
    expect((await first.run((p) => p.listEvents(signedIn(stranger)))).items).toEqual([]);

    await tx
      .update(model.competitions)
      .set({ publishedAt: null })
      .where(eq(model.competitions.id, second.competitionId));

    expect((await first.run((p) => p.listEvents(signedIn(user)))).items).toMatchObject([
      { competition_id: first.competitionId },
    ]);

    await first.competitions.run((c) => c.remove(first.owner, first.competitionId));
    expect((await first.run((p) => p.listEvents(signedIn(user)))).items).toEqual([]);
  }));

test("a caller lists only their own participants: the session's and the guest token's, nobody else's", () =>
  rolledBack(async (tx) => {
    const { run, competitionId } = await setup(tx);
    const user = await createUser(tx, "Grace");
    const mine = await run((p) => p.register(user, competitionId, {}));

    const theirs = await run((p) =>
      p.register(null, competitionId, { first_name: "Ada", last_name: "Test", email: "ada@example.com" }),
    );

    const eve = await run((p) =>
      p.register(null, competitionId, { first_name: "Eve", last_name: "Test", email: "eve@example.com" }),
    );

    expect((await run((p) => p.listOwn(signedIn(user), { competition_id: competitionId }))).items).toEqual([
      mine.participant,
    ]);

    const multipleGuests = (
      await run((p) =>
        p.listOwn(
          { user: null, guestTokens: [theirs.guest_token!, eve.guest_token!] },
          { competition_id: competitionId },
        ),
      )
    ).items;

    expect(multipleGuests.map((e) => e.id).sort()).toEqual([theirs.participant.id, eve.participant.id].sort());

    const both = (
      await run((p) =>
        p.listOwn(
          { user, guestTokens: theirs.guest_token ? [theirs.guest_token] : [] },
          { competition_id: competitionId },
        ),
      )
    ).items;

    expect(both.map((e) => e.id).sort()).toEqual([mine.participant.id, theirs.participant.id].sort());
    expect((await run((p) => p.listOwn(guest(null), { competition_id: competitionId }))).items).toEqual([]);
    expect((await run((p) => p.listOwn(signedIn(user), { competition_id: crypto.randomUUID() }))).items).toEqual([]);
  }));

test("signing in claims the guest participants with the user's verified email, in every competition", () =>
  rolledBack(async (tx) => {
    const [a, b] = [await setup(tx), await setup(tx)];
    const user = await createUser(tx, "Grace");

    const inA = await a.run((p) =>
      p.register(null, a.competitionId, { first_name: "G", last_name: "Test", email: user.email }),
    );

    await b.run((p) =>
      p.register(null, b.competitionId, { first_name: "G", last_name: "Test", email: user.email.toUpperCase() }),
    );
    await a.participants.run((p) => p.claimGuestParticipants(user.id));
    expect((await a.run((p) => p.listOwn(signedIn(user)))).items).toMatchObject([
      { first_name: "Grace" },
      { first_name: "Grace" },
    ]);
    expect((await a.run((p) => p.listOwn(guest(inA.guest_token)))).items).toEqual([]);
  }));

test("an account without a name keeps the guest's name when claiming, and registers under its email", () =>
  rolledBack(async (tx) => {
    const [a, b] = [await setup(tx), await setup(tx)];
    const user = await createUser(tx, "");
    await a.run((p) => p.register(null, a.competitionId, { first_name: "Ada", last_name: "Test", email: user.email }));
    await a.participants.run((p) => p.claimGuestParticipants(user.id));
    expect((await a.run((p) => p.listOwn(signedIn(user)))).items).toMatchObject([{ first_name: "Ada" }]);
    expect((await b.run((p) => p.register(user, b.competitionId, {}))).participant.first_name).toBe(
      user.email.toLowerCase(),
    );
  }));

test("an unverified email claims nothing", () =>
  rolledBack(async (tx) => {
    const { run, participants, competitionId } = await setup(tx);
    const user = await createUser(tx, "Mallory", false);

    const registered = await run((p) =>
      p.register(null, competitionId, { first_name: "G", last_name: "Test", email: user.email }),
    );

    await participants.run((p) => p.claimGuestParticipants(user.id));
    expect((await run((p) => p.listOwn(signedIn(user)))).items).toEqual([]);
    expect((await run((p) => p.listOwn(guest(registered.guest_token)))).items).toHaveLength(1);
  }));

test("claiming skips a competition the user already registered for under an earlier email", () =>
  rolledBack(async (tx) => {
    const { run, participants, competitionId } = await setup(tx);
    const user = await createUser(tx, "Grace");
    await run((p) => p.register(user, competitionId, {}));
    const email = `new-${crypto.randomUUID()}@blikka.test`;
    await tx.update(model.user).set({ email }).where(eq(model.user.id, user.id));
    const registered = await run((p) => p.register(null, competitionId, { first_name: "G", last_name: "Test", email }));
    await participants.run((p) => p.claimGuestParticipants(user.id));
    expect((await run((p) => p.listOwn(signedIn(user), { competition_id: competitionId }))).items).toHaveLength(1);
    expect((await run((p) => p.listOwn(guest(registered.guest_token)))).items).toHaveLength(1);
  }));

test("topics stay locked and nameless until submissions open; then a participant marks one done and replaces it until close", () =>
  rolledBack(async (tx) => {
    const { run, fails, competitions, owner, competitionId } = await setup(tx);

    const { participant, guest_token } = await run((p) =>
      p.register(null, competitionId, { first_name: "Ada", last_name: "Test", email: "ada@example.com" }),
    );

    const ada = guest(guest_token);
    const [open] = (await run((p) => p.listTopics(ada, participant.id))).items;
    expect(open).toEqual({
      id: open!.id,
      position: 1,
      name: null,
      status: "locked",
      opens_at: null,
      closes_at: null,
      photo: null,
      sponsor: null,
    });
    expect(await fails((p) => p.submit(ada, participant.id, open!.id))).toBe("TopicNotOpen");

    await tx.insert(model.topics).values({ competitionId, name: "Street", position: 2 });
    const opensAt = new Date(Date.now() - 60 * 60 * 1000);
    await competitions.run((c) => c.update(owner, competitionId, { opens_at: opensAt }));
    expect((await run((p) => p.listTopics(ada, participant.id))).items).toMatchObject([
      { name: "Open", status: "open" },
      { name: "Street", status: "open" },
    ]);

    const first = await run((p) => p.submit(ada, participant.id, open!.id));
    const replaced = await run((p) => p.submit(ada, participant.id, open!.id));
    expect(replaced).toMatchObject({ id: first.id, created_at: first.created_at });
    expect((await run((p) => p.listTopics(ada, participant.id))).items.map((t) => t.status)).toEqual(["done", "open"]);

    await competitions.run((c) => c.update(owner, competitionId, { closes_at: new Date(Date.now() - 1000) }));
    expect((await run((p) => p.listTopics(ada, participant.id))).items.map((t) => t.status)).toEqual([
      "done",
      "missed",
    ]);
    expect(await fails((p) => p.submit(ada, participant.id, open!.id))).toBe("TopicNotOpen");
  }));

test("in sequence, the next topic unlocks on submit, each with its own time limit from when it unlocked", () =>
  rolledBack(async (tx) => {
    const { run, fails, competitions, owner, competitionId } = await setup(tx);
    await tx.insert(model.topics).values({ competitionId, name: "Street", position: 2 });

    await competitions.run((c) =>
      c.update(owner, competitionId, {
        opens_at: new Date(Date.now() - 60 * 60 * 1000),
        topics_in_sequence: true,
        minutes_per_topic: 30,
      }),
    );

    const { participant, guest_token } = await run((p) =>
      p.register(null, competitionId, { first_name: "Ada", last_name: "Test", email: "ada@example.com" }),
    );

    const ada = guest(guest_token);
    const [first, second] = (await run((p) => p.listTopics(ada, participant.id))).items;
    expect(first).toMatchObject({ name: "Open", status: "open" });
    expect(first!.closes_at).toEqual(new Date(participant.created_at.getTime() + 30 * 60 * 1000));
    expect(second).toMatchObject({ name: null, status: "locked", closes_at: null });
    expect(await fails((p) => p.submit(ada, participant.id, second!.id))).toBe("TopicNotOpen");

    const submitted = await run((p) => p.submit(ada, participant.id, first!.id));
    const [, unlocked] = (await run((p) => p.listTopics(ada, participant.id))).items;
    expect(unlocked).toMatchObject({ name: "Street", status: "open" });
    expect(unlocked!.closes_at).toEqual(new Date(submitted.created_at.getTime() + 30 * 60 * 1000));
  }));

test("topics with their own opening: nothing opens before the event, then a future one waits and shows when", () =>
  rolledBack(async (tx) => {
    const { run, fails, competitions, owner, competitionId } = await setup(tx);
    const topics = runner(tx, TopicsService, TopicsService.layer);
    await tx.insert(model.topics).values({ competitionId, name: "Street", position: 2 });
    await tx.insert(model.topics).values({ competitionId, name: "Night", position: 3 });

    const { participant, guest_token } = await run((p) =>
      p.register(null, competitionId, { first_name: "Ada", last_name: "Test", email: "ada@example.com" }),
    );

    const ada = guest(guest_token);
    const [open, , night] = (await run((p) => p.listTopics(ada, participant.id))).items;
    const inAnHour = new Date(Date.now() + 60 * 60 * 1000);
    await topics.run((t) => t.update(owner, open!.id, { opens_at: new Date(Date.now() - 1000) }));
    await topics.run((t) => t.update(owner, night!.id, { opens_at: inAnHour }));

    expect((await run((p) => p.listTopics(ada, participant.id))).items.map((t) => t.status)).toEqual([
      "locked",
      "locked",
      "locked",
    ]);
    expect(await fails((p) => p.submit(ada, participant.id, open!.id))).toBe("TopicNotOpen");

    await competitions.run((c) => c.update(owner, competitionId, { opens_at: new Date(Date.now() - 1000) }));
    expect((await run((p) => p.listTopics(ada, participant.id))).items).toMatchObject([
      { name: "Open", status: "open", opens_at: null },
      { name: "Street", status: "open", opens_at: null },
      { name: null, status: "locked", opens_at: inAnHour },
    ]);
    await run((p) => p.submit(ada, participant.id, open!.id));
    expect(await fails((p) => p.submit(ada, participant.id, night!.id))).toBe("TopicNotOpen");

    await topics.run((t) => t.update(owner, open!.id, { closes_at: new Date() }));
    expect(await fails((p) => p.submit(ada, participant.id, open!.id))).toBe("TopicNotOpen");
    expect(await topics.fails((t) => t.update(owner, night!.id, { closes_at: new Date() }))).toBe("TopicWindowInvalid");
  }));

test("only the participant's owner sees its topics or submits, and only to a topic of its competition", () =>
  rolledBack(async (tx) => {
    const { run, fails, competitions, owner, competitionId } = await setup(tx);
    await competitions.run((c) => c.update(owner, competitionId, { opens_at: new Date(Date.now() - 1000) }));

    const ada = await run((p) =>
      p.register(null, competitionId, { first_name: "Ada", last_name: "Test", email: "ada@example.com" }),
    );

    const eve = guest(
      (
        await run((p) =>
          p.register(null, competitionId, { first_name: "Eve", last_name: "Test", email: "eve@example.com" }),
        )
      ).guest_token,
    );

    const [topic] = (await run((p) => p.listTopics(guest(ada.guest_token), ada.participant.id))).items;
    expect(await fails((p) => p.listTopics(eve, ada.participant.id))).toBe("ParticipantNotFound");
    expect(await fails((p) => p.submit(eve, ada.participant.id, topic!.id))).toBe("ParticipantNotFound");
    expect(await fails((p) => p.submit(guest(ada.guest_token), ada.participant.id, crypto.randomUUID()))).toBe(
      "TopicNotFound",
    );
  }));

test("with classes, registering needs one of the event's classes, and the participant sees only its class's topics", () =>
  rolledBack(async (tx) => {
    const { run, fails, competitions, owner, competitionId } = await setup(tx);
    await tx.insert(model.topics).values({ competitionId, name: "Street", position: 2 });

    const [youth] = await tx
      .insert(model.classes)
      .values({ competitionId, name: "Youth", firstPosition: 2, topicCount: 1 })
      .returning();

    const ada = { first_name: "Ada", last_name: "Test", email: "ada@example.com" };
    expect(await fails((p) => p.register(null, competitionId, ada))).toBe("ClassRequired");
    expect(await fails((p) => p.register(null, competitionId, { ...ada, class_id: crypto.randomUUID() }))).toBe(
      "ClassNotFound",
    );

    const { slug } = await competitions.run((c) => c.get(owner, competitionId));
    expect((await run((p) => p.getPublished(slug))).classes).toEqual([
      { id: youth!.id, name: "Youth", description: "" },
    ]);
    expect(await run((p) => p.getPublished(slug))).toMatchObject({
      organization: {
        name: expect.any(String),
        avatar_url: null,
        social_avatar_url: null,
      },
      topic_count: 2,
    });

    const { participant, guest_token } = await run((p) =>
      p.register(null, competitionId, { ...ada, class_id: youth!.id }),
    );

    expect(participant.class_id).toBe(youth!.id);
    await competitions.run((c) => c.update(owner, competitionId, { opens_at: new Date(Date.now() - 1000) }));
    const topics = (await run((p) => p.listTopics(guest(guest_token), participant.id))).items;
    expect(topics).toMatchObject([{ name: "Street", status: "open" }]);

    const [outside] = await tx
      .select()
      .from(model.topics)
      .where(and(eq(model.topics.competitionId, competitionId), eq(model.topics.position, 1)));

    expect(await fails((p) => p.submit(guest(guest_token), participant.id, outside!.id))).toBe("TopicNotFound");

    const user = await createUser(tx, "Grace");
    expect(await fails((p) => p.register(user, competitionId, {}))).toBe("ClassRequired");
  }));

test("with divisions, registering needs one of the event's divisions", () =>
  rolledBack(async (tx) => {
    const { run, fails, competitions, owner, competitionId } = await setup(tx);

    const [phone] = await tx
      .insert(model.divisions)
      .values({ competitionId, name: "Phone", icon: "smartphone" })
      .returning();

    const ada = { first_name: "Ada", last_name: "Test", email: "ada@example.com" };
    expect(await fails((p) => p.register(null, competitionId, ada))).toBe("DivisionRequired");
    expect(await fails((p) => p.register(null, competitionId, { ...ada, division_id: crypto.randomUUID() }))).toBe(
      "DivisionNotFound",
    );

    const { slug } = await competitions.run((c) => c.get(owner, competitionId));
    expect((await run((p) => p.getPublished(slug))).divisions).toEqual([
      { id: phone!.id, name: "Phone", icon: "smartphone" },
    ]);

    const { participant } = await run((p) => p.register(null, competitionId, { ...ada, division_id: phone!.id }));
    expect(participant.division_id).toBe(phone!.id);
  }));

test("in a typed event people register with the number they were given: a live participant's is taken, a removed one's is free, and the lookup says which", () =>
  rolledBack(async (tx) => {
    const { run, fails, participants, competitions, owner, competitionId } = await setup(tx);
    await competitions.run((c) => c.update(owner, competitionId, { reference_mode: "typed" }));

    const guestWith = (name: string, reference?: number) => ({
      first_name: name,
      last_name: "Test",
      email: `${name}@example.com`,
      reference,
    });

    const state = (reference: number) => run((p) => p.referenceState(competitionId, reference)).then((s) => s.state);

    expect(await fails((p) => p.register(null, competitionId, guestWith("ada")))).toBe("ReferenceRequired");
    expect(await state(142)).toBe("free");

    const ada = await run((p) => p.register(null, competitionId, guestWith("ada", 142)));
    expect(ada.participant.reference).toBe(142);
    expect(await state(142)).toBe("registered");
    expect(await fails((p) => p.register(null, competitionId, guestWith("bo", 142)))).toBe("ReferenceTaken");

    const user = await createUser(tx, "Grace");
    const grace = await run((p) => p.register(user, competitionId, { reference: 7 }));
    expect(grace.participant.reference).toBe(7);
    expect((await run((p) => p.register(user, competitionId, {}))).participant.id).toBe(grace.participant.id);

    await participants.run((p) => p.remove(owner, ada.participant.id));
    expect(await state(142)).toBe("free");
    expect((await run((p) => p.register(null, competitionId, guestWith("cy", 142)))).participant.reference).toBe(142);

    expect(await fails((p) => p.referenceState(crypto.randomUUID(), 142))).toBe("CompetitionNotFound");
  }));

test("an assigned event ignores a sent number, and how numbers are given can't change once submissions open", () =>
  rolledBack(async (tx) => {
    const { run, competitions, owner, competitionId } = await setup(tx);

    const ada = await run((p) =>
      p.register(null, competitionId, {
        first_name: "Ada",
        last_name: "Test",
        email: "ada@example.com",
        reference: 900,
      }),
    );

    expect(ada.participant.reference).toBe(1);
    await competitions.run((c) => c.update(owner, competitionId, { opens_at: new Date(Date.now() - 1000) }));
    expect(await competitions.fails((c) => c.update(owner, competitionId, { reference_mode: "typed" }))).toBe(
      "CompetitionOpen",
    );
    expect(await competitions.run((c) => c.update(owner, competitionId, { reference_mode: "assigned" }))).toMatchObject(
      { reference_mode: "assigned" },
    );
  }));

test("a guest claims a row added in advance only with its number and email together, and keeps the organizer's details", () =>
  rolledBack(async (tx) => {
    const { run, fails, participants, competitions, owner, competitionId } = await setup(tx);

    const added = await participants.run((p) =>
      p.create(owner, {
        competition_id: competitionId,
        first_name: "Ada",
        last_name: "Lovelace",
        email: "ada@example.com",
      }),
    );

    const asGuest = (reference?: number) => ({
      first_name: "ada",
      last_name: "Test",
      email: "ADA@example.com",
      reference,
    });

    expect(await termsAcceptedAt(tx, added.id)).toBeNull();
    expect(await run((p) => p.referenceState(competitionId, added.reference)).then((s) => s.state)).toBe("added");
    expect(await fails((p) => p.register(null, competitionId, asGuest()))).toBe("ReferenceRequired");
    expect(await fails((p) => p.register(null, competitionId, asGuest(added.reference + 1)))).toBe(
      "RegistrationMismatch",
    );

    const claimed = await run((p) => p.register(null, competitionId, asGuest(added.reference)));
    expect(claimed.participant).toMatchObject({
      id: added.id,
      first_name: "Ada",
      last_name: "Lovelace",
      reference: added.reference,
    });
    expect((await run((p) => p.listOwn(guest(claimed.guest_token), { competition_id: competitionId }))).items).toEqual([
      claimed.participant,
    ]);
    expect(await participants.run((p) => p.get(owner, added.id))).toMatchObject({ registered_at: expect.any(Date) });
    expect(await termsAcceptedAt(tx, added.id)).toBeInstanceOf(Date);
    expect(await run((p) => p.referenceState(competitionId, added.reference)).then((s) => s.state)).toBe("registered");

    await competitions.run((c) => c.update(owner, competitionId, { reference_mode: "typed" }));

    await participants.run((p) =>
      p.create(owner, {
        competition_id: competitionId,
        first_name: "Bo",
        last_name: "Test",
        email: "bo@example.com",
        reference: 42,
      }),
    );

    expect(
      await fails((p) =>
        p.register(null, competitionId, {
          first_name: "Eve",
          last_name: "Test",
          email: "eve@example.com",
          reference: 42,
        }),
      ),
    ).toBe("RegistrationMismatch");
    expect(await fails((p) => p.register(null, competitionId, { email: "eve@example.com", reference: 42 }))).toBe(
      "RegistrationMismatch",
    );
    expect(
      (await run((p) => p.register(null, competitionId, { email: "bo@example.com", reference: 42 }))).participant
        .reference,
    ).toBe(42);
  }));

test("a signed-in participant claims the row added for their verified email by registering for that event, not by signing in", () =>
  rolledBack(async (tx) => {
    const { run, participants, owner, competitionId } = await setup(tx);
    const user = await createUser(tx, "Grace");

    const added = await participants.run((p) =>
      p.create(owner, { competition_id: competitionId, first_name: "Grace", last_name: "Hopper", email: user.email }),
    );

    await participants.run((p) => p.claimGuestParticipants(user.id));
    expect((await run((p) => p.listOwn(signedIn(user), { competition_id: competitionId }))).items).toEqual([]);

    const registered = await run((p) => p.register(user, competitionId, { reference: 999 }));
    expect(registered.participant).toMatchObject({
      id: added.id,
      first_name: "Grace",
      last_name: "Hopper",
      reference: added.reference,
    });
    expect(await participants.run((p) => p.get(owner, added.id))).toMatchObject({ signed_in: true });
  }));

test("a participant changes their name, email, class and division until the event closes, the class only until a photo is in, and nobody else can", () =>
  rolledBack(async (tx) => {
    const { run, fails, competitions, owner, competitionId } = await setup(tx);
    await tx.insert(model.topics).values({ competitionId, name: "Street", position: 2 });

    const [adult, youth] = await tx
      .insert(model.classes)
      .values([
        { competitionId, name: "Adult", firstPosition: 1, topicCount: 1 },
        { competitionId, name: "Youth", firstPosition: 2, topicCount: 1 },
      ])
      .returning();

    const [phone, camera] = await tx
      .insert(model.divisions)
      .values([
        { competitionId, name: "Phone" },
        { competitionId, name: "Camera" },
      ])
      .returning();

    const groups = { class_id: adult!.id, division_id: phone!.id };

    const ada = await run((p) =>
      p.register(null, competitionId, { first_name: "Ada", last_name: "Test", email: "ada@example.com", ...groups }),
    );

    const eve = await run((p) =>
      p.register(null, competitionId, { first_name: "Eve", last_name: "Test", email: "eve@example.com", ...groups }),
    );

    const asAda = guest(ada.guest_token);
    const id = ada.participant.id;

    expect(await fails((p) => p.update(guest(eve.guest_token), id, { first_name: "Not", last_name: "Ada" }))).toBe(
      "ParticipantNotFound",
    );

    expect(
      await run((p) =>
        p.update(asAda, id, {
          first_name: "Ada",
          last_name: "Lovelace",
          email: "Lovelace@Example.com",
          class_id: youth!.id,
          division_id: camera!.id,
        }),
      ),
    ).toMatchObject({
      first_name: "Ada",
      last_name: "Lovelace",
      email: "lovelace@example.com",
      class_id: youth!.id,
      division_id: camera!.id,
      reference: ada.participant.reference,
      signed_in: false,
      added_in_advance: false,
    });

    expect(await fails((p) => p.update(asAda, id, { email: "EVE@example.com" }))).toBe("AlreadyRegistered");
    expect(await fails((p) => p.update(asAda, id, { class_id: crypto.randomUUID() }))).toBe("ClassNotFound");
    expect(await fails((p) => p.update(asAda, id, { division_id: crypto.randomUUID() }))).toBe("DivisionNotFound");

    await competitions.run((c) => c.update(owner, competitionId, { opens_at: new Date(Date.now() - 60_000) }));
    const [street] = (await run((p) => p.listTopics(asAda, id))).items;
    await run((p) => p.submit(asAda, id, street!.id));

    expect(await fails((p) => p.update(asAda, id, { class_id: adult!.id }))).toBe("EntryLocked");
    // The class it already has isn't a change.
    expect(await run((p) => p.update(asAda, id, { class_id: youth!.id, division_id: phone!.id }))).toMatchObject({
      class_id: youth!.id,
      division_id: phone!.id,
    });

    await competitions.run((c) => c.update(owner, competitionId, { closes_at: new Date(Date.now() - 1000) }));
    expect(await fails((p) => p.update(asAda, id, { first_name: "Ada" }))).toBe("RegistrationClosed");
  }));

test("a signed-in participant keeps their account's email, and one added in advance keeps what the organizer set", () =>
  rolledBack(async (tx) => {
    const { run, fails, participants, competitionId, owner } = await setup(tx);
    const [phone] = await tx.insert(model.divisions).values({ competitionId, name: "Phone" }).returning();
    const [camera] = await tx.insert(model.divisions).values({ competitionId, name: "Camera" }).returning();

    const user = await createUser(tx, "Grace");
    const grace = await run((p) => p.register(user, competitionId, { division_id: phone!.id }));
    expect(grace.participant).toMatchObject({ signed_in: true, added_in_advance: false });
    expect(await fails((p) => p.update(signedIn(user), grace.participant.id, { email: "other@example.com" }))).toBe(
      "EntryLocked",
    );
    expect(
      await run((p) => p.update(signedIn(user), grace.participant.id, { first_name: "Grace", last_name: "Hopper" })),
    ).toMatchObject({
      first_name: "Grace",
      last_name: "Hopper",
    });

    const added = await participants.run((p) =>
      p.create(owner, {
        competition_id: competitionId,
        first_name: "Ada",
        last_name: "Test",
        email: "ada@example.com",
        division_id: phone!.id,
      }),
    );

    // Added an hour before it's registered with, as it would be outside this one transaction.
    await tx
      .update(model.participants)
      .set({ createdAt: new Date(Date.now() - 60 * 60 * 1000) })
      .where(eq(model.participants.id, added.id));

    const { guest_token } = await run((p) =>
      p.register(null, competitionId, { email: "ada@example.com", reference: added.reference }),
    );

    const ada = guest(guest_token);
    expect(await run((p) => p.requireParticipantOwner(ada, added.id))).toMatchObject({ added_in_advance: true });
    expect(await fails((p) => p.update(ada, added.id, { email: "lovelace@example.com" }))).toBe("EntryLocked");
    expect(await fails((p) => p.update(ada, added.id, { division_id: camera!.id }))).toBe("EntryLocked");
    expect(await run((p) => p.update(ada, added.id, { first_name: "Ada", last_name: "Lovelace" }))).toMatchObject({
      first_name: "Ada",
      last_name: "Lovelace",
    });
  }));

test("a participant starts over by removing their own entry and enters again with the same number, until a photo is in or the event closes", () =>
  rolledBack(async (tx) => {
    const { run, fails, participants, competitions, owner, competitionId } = await setup(tx);
    await competitions.run((c) => c.update(owner, competitionId, { reference_mode: "typed" }));
    const ada = { first_name: "Ada", last_name: "Test", email: "ada@example.com", reference: 124 };

    const first = await run((p) => p.register(null, competitionId, ada));
    expect(await fails((p) => p.remove(guest("blikka_pgt_wrong"), first.participant.id))).toBe("ParticipantNotFound");
    const removed = await run((p) => p.remove(guest(first.guest_token), first.participant.id));
    expect(removed).toEqual({ competition_id: competitionId });

    const [deletedRow] = await tx
      .select({ guestTokenHash: model.participants.guestTokenHash })
      .from(model.participants)
      .where(eq(model.participants.id, first.participant.id));

    expect(deletedRow!.guestTokenHash).toBeNull();
    expect((await run((p) => p.listOwn(guest(first.guest_token), { competition_id: competitionId }))).items).toEqual(
      [],
    );
    expect(await fails((p) => p.remove(guest(first.guest_token), first.participant.id))).toBe("ParticipantNotFound");
    expect(await run((p) => p.referenceState(competitionId, 124)).then((s) => s.state)).toBe("free");

    const again = await run((p) => p.register(null, competitionId, ada));
    expect(again.participant).toMatchObject({ reference: 124, email: "ada@example.com" });
    expect(again.participant.id).not.toBe(first.participant.id);
    expect((await participants.run((p) => p.list(owner, { competition_id: competitionId }))).items).toHaveLength(1);

    const user = await createUser(tx, "Grace");
    const grace = await run((p) => p.register(user, competitionId, { reference: 7 }));
    await run((p) => p.remove(signedIn(user), grace.participant.id));
    expect((await run((p) => p.register(user, competitionId, { reference: 7 }))).participant.reference).toBe(7);

    const [open] = (await run((p) => p.listTopics(guest(again.guest_token), again.participant.id))).items;
    await competitions.run((c) => c.update(owner, competitionId, { opens_at: new Date(Date.now() - 1000) }));
    await run((p) => p.submit(guest(again.guest_token), again.participant.id, open!.id));
    expect(await fails((p) => p.remove(guest(again.guest_token), again.participant.id))).toBe("EntryLocked");

    await competitions.run((c) => c.update(owner, competitionId, { closes_at: new Date(Date.now() - 1000) }));
    const graceAgain = (await run((p) => p.listOwn(signedIn(user), { competition_id: competitionId }))).items;
    expect(await fails((p) => p.remove(signedIn(user), graceAgain[0]!.id))).toBe("RegistrationClosed");
  }));

test("an entry an organizer added can't be removed by the participant, and in an assigned event entering again gets the old number back", () =>
  rolledBack(async (tx) => {
    const { run, fails, participants, owner, competitionId } = await setup(tx);

    const added = await participants.run((p) =>
      p.create(owner, {
        competition_id: competitionId,
        first_name: "Ada",
        last_name: "Test",
        email: "ada@example.com",
      }),
    );

    await tx
      .update(model.participants)
      .set({ createdAt: new Date(Date.now() - 60 * 60 * 1000) })
      .where(eq(model.participants.id, added.id));

    const { guest_token } = await run((p) =>
      p.register(null, competitionId, { email: "ada@example.com", reference: added.reference }),
    );

    expect(await fails((p) => p.remove(guest(guest_token), added.id))).toBe("EntryLocked");

    const bo = { first_name: "Bo", last_name: "Test", email: "bo@example.com" };
    const first = await run((p) => p.register(null, competitionId, bo));
    await run((p) => p.register(null, competitionId, { first_name: "Cy", last_name: "Test", email: "cy@example.com" }));
    await run((p) => p.remove(guest(first.guest_token), first.participant.id));
    const again = await run((p) => p.register(null, competitionId, bo));
    expect(again.participant.reference).toBe(first.participant.reference);
  }));

test("a signed-in participant's name is the account's, split at its last space, or the one they typed without one", () =>
  rolledBack(async (tx) => {
    const [a, b] = [await setup(tx), await setup(tx)];
    const grace = await createUser(tx, "Grace Brewster Hopper");
    const nameless = await createUser(tx, "");
    const typed = { first_name: "Ada", last_name: "Lovelace" };

    expect((await a.run((p) => p.register(grace, a.competitionId, typed))).participant).toMatchObject({
      first_name: "Grace Brewster",
      last_name: "Hopper",
    });
    expect((await b.run((p) => p.register(nameless, b.competitionId, typed))).participant).toMatchObject(typed);
  }));

test("live competition exposes active org terms and registration pins each participant to the exact accepted version", () =>
  rolledBack(async (tx) => {
    const { run, participants, competitions, owner, competitionId } = await setup(tx);
    const comp = await competitions.run((c) => c.get(owner, competitionId));
    const orgs = runner(tx, OrganizationsService, OrganizationsService.layer);

    const beforeTerms = await run((l) => l.getPublished(comp.slug));
    expect(beforeTerms.terms).toBeNull();

    const p0 = await run((l) =>
      l.register(null, competitionId, { first_name: "Zero", last_name: "Terms", email: "zero@example.com" }),
    );

    const p0Detail = await participants.run((p) => p.get(owner, p0.participant.id));
    expect(p0Detail.terms_accepted_at).toBeInstanceOf(Date);
    expect(p0Detail.organizer_terms_version).toBeNull();
    expect(p0Detail.platform_terms_version).toBe(PLATFORM_TERMS_VERSION);

    const savedV1 = await orgs.run((o) =>
      o.saveTerms(owner, comp.organization_id, { content_en: "# V1 EN", content_sv: "# V1 SV" }),
    );

    expect(savedV1.has_live_event).toBe(true);

    const withV1 = await run((l) => l.getPublished(comp.slug));
    expect(withV1.terms).toMatchObject({ version: 1, content_en: "# V1 EN", content_sv: "# V1 SV" });

    const p1 = await run((l) =>
      l.register(null, competitionId, { first_name: "First", last_name: "Terms", email: "first@example.com" }),
    );

    await orgs.run((o) => o.saveTerms(owner, comp.organization_id, { content_en: "# V2 EN", content_sv: "" }));

    const p2 = await run((l) =>
      l.register(null, competitionId, { first_name: "Second", last_name: "Terms", email: "second@example.com" }),
    );

    const p1Detail = await participants.run((p) => p.get(owner, p1.participant.id));
    const p2Detail = await participants.run((p) => p.get(owner, p2.participant.id));
    expect(p1Detail.organizer_terms_version).toBe(1);
    expect(p2Detail.organizer_terms_version).toBe(2);

    const termsAfter = await orgs.run((o) => o.getTerms(owner, comp.organization_id));
    expect(termsAfter.versions.map((v) => ({ version: v.version, accepted: v.accepted_count }))).toEqual([
      { version: 2, accepted: 1 },
      { version: 1, accepted: 1 },
    ]);
  }));
