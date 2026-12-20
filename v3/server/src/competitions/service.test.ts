import { ValidationFindingDetails } from "@blikka/photos/validate";
import { expect, test } from "bun:test";
import * as model from "../db/model.ts";
import { createOrganization, createUser, rolledBack, runner, type Tx } from "../db/testDb.ts";
import { CompetitionsService } from "./service.ts";

const setup = async (tx: Tx) => {
  const owner = await createUser(tx, "Owner");
  const organizationId = await createOrganization(tx, owner);
  const s = runner(tx, CompetitionsService, CompetitionsService.layer);

  const { id } = await s.run((c) =>
    c.create(owner, {
      organization_id: organizationId,
      name: `Marathon ${crypto.randomUUID()}`,
      time_zone: "Europe/Stockholm",
    }),
  );

  return { ...s, owner, organizationId, id };
};

test("a new competition is an unpublished draft with no window", () =>
  rolledBack(async (tx) => {
    const { run, owner, id } = await setup(tx);
    expect(await run((s) => s.get(owner, id))).toMatchObject({
      description: "",
      time_zone: "Europe/Stockholm",
      published_at: null,
      opens_at: null,
      closes_at: null,
      topics_in_sequence: false,
      minutes_per_topic: null,
    });
  }));

test("create takes the name and time zone; a taken name is refused", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, organizationId } = await setup(tx);

    const input = {
      organization_id: organizationId,
      name: `Walk ${crypto.randomUUID()}`,
      time_zone: "America/New_York",
    };

    expect(await run((s) => s.create(owner, input))).toMatchObject({ name: input.name, time_zone: "America/New_York" });
    expect(await fails((s) => s.create(owner, input))).toBe("CompetitionNameTaken");
  }));

test("update changes only the fields sent", () =>
  rolledBack(async (tx) => {
    const { run, owner, id } = await setup(tx);
    const opens_at = new Date("2026-12-01T08:00:00Z");
    const name = `Renamed ${crypto.randomUUID()}`;
    expect(await run((s) => s.update(owner, id, { name, opens_at }))).toMatchObject({
      name,
      description: "",
      opens_at,
    });
    expect(await run((s) => s.update(owner, id, { description: "Shoot the city" }))).toMatchObject({ name, opens_at });
  }));

test("renaming a draft moves its link unless the new one is taken; a published event keeps its link", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, organizationId, id } = await setup(tx);
    const suffix = crypto.randomUUID();
    const draft = await run((s) => s.update(owner, id, { name: `Draft ${suffix}` }));
    expect(draft.slug).toBe(`draft-${suffix}`);

    const other = { organization_id: organizationId, name: `Other ${suffix}`, time_zone: "Europe/Stockholm" };
    await run((s) => s.create(owner, other));
    expect(await fails((s) => s.update(owner, id, { name: `Other ${suffix}` }))).toBe("CompetitionNameTaken");

    await tx.insert(model.topics).values({ competitionId: id, name: "Open", position: 1 });
    await run((s) => s.publish(owner, id));
    expect(await run((s) => s.update(owner, id, { name: `Published ${suffix}` }))).toMatchObject({
      name: `Published ${suffix}`,
      slug: `draft-${suffix}`,
    });
  }));

test("closing before opening is refused, also against the stored bound", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, id } = await setup(tx);
    await run((s) => s.update(owner, id, { opens_at: new Date("2026-12-01T08:00:00Z") }));
    expect(await fails((s) => s.update(owner, id, { closes_at: new Date("2026-12-01T08:00:00Z") }))).toBe(
      "CompetitionWindowInvalid",
    );
    expect(await run((s) => s.update(owner, id, { opens_at: null, closes_at: new Date() }))).toMatchObject({
      opens_at: null,
    });
  }));

test("a time limit needs topics in sequence, also against the stored settings", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, id } = await setup(tx);
    expect(await fails((s) => s.update(owner, id, { minutes_per_topic: 30 }))).toBe("TimeLimitNeedsSequence");
    expect(await run((s) => s.update(owner, id, { topics_in_sequence: true, minutes_per_topic: 30 }))).toMatchObject({
      topics_in_sequence: true,
      minutes_per_topic: 30,
    });
    expect(await fails((s) => s.update(owner, id, { topics_in_sequence: false }))).toBe("TimeLimitNeedsSequence");
    expect(await run((s) => s.update(owner, id, { topics_in_sequence: false, minutes_per_topic: null }))).toMatchObject(
      { topics_in_sequence: false, minutes_per_topic: null },
    );
  }));

test("publishing needs a topic, keeps the first published_at, and unpublishing clears it", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, id } = await setup(tx);
    expect(await fails((s) => s.publish(owner, id))).toBe("CompetitionHasNoTopics");
    await tx.insert(model.topics).values({ competitionId: id, name: "Open", position: 1 });
    const { published_at } = await run((s) => s.publish(owner, id));
    expect(published_at).toBeInstanceOf(Date);
    expect((await run((s) => s.publish(owner, id))).published_at).toEqual(published_at);
    expect((await run((s) => s.unpublish(owner, id))).published_at).toBeNull();
  }));

test("a deleted competition is gone, and outsiders can't touch one", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, id } = await setup(tx);
    const stranger = await createUser(tx, "Stranger");
    expect(await fails((s) => s.update(stranger, id, { name: "Mine" }))).toBe("CompetitionNotFound");
    expect(await fails((s) => s.remove(stranger, id))).toBe("CompetitionNotFound");
    await run((s) => s.remove(owner, id));
    expect(await fails((s) => s.get(owner, id))).toBe("CompetitionNotFound");
    expect(await fails((s) => s.update(owner, id, { name: "Back" }))).toBe("CompetitionNotFound");
  }));

test("a deleted competition frees its slug for reuse", () =>
  rolledBack(async (tx) => {
    const { run, owner, organizationId } = await setup(tx);
    const name = `Reusable ${crypto.randomUUID()}`;
    const first = await run((s) => s.create(owner, { organization_id: organizationId, name, time_zone: "UTC" }));
    await run((s) => s.remove(owner, first.id));

    const second = await run((s) => s.create(owner, { organization_id: organizationId, name, time_zone: "UTC" }));
    expect(second.slug).toBe(first.slug);
    expect(second.id).not.toBe(first.id);
  }));

test("overview aggregates class completion, validation flags, upload pace, and peer voting", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, id } = await setup(tx);
    const now = new Date();
    const opensAt = new Date(now.getTime() - 45 * 60_000);
    const closesAt = new Date(now.getTime() + 75 * 60_000);

    const [topic] = await tx.insert(model.topics).values({ competitionId: id, name: "Light", position: 1 }).returning();

    const [class24] = await tx
      .insert(model.classes)
      .values({ competitionId: id, name: "24h", firstPosition: 1, topicCount: 1 })
      .returning();

    await run((s) => s.update(owner, id, { opens_at: opensAt, closes_at: closesAt }));
    await run((s) => s.publish(owner, id));

    const [ada, bob] = await tx
      .insert(model.participants)
      .values([
        {
          competitionId: id,
          classId: class24!.id,
          firstName: "Ada",
          lastName: "Done",
          email: "ada@example.com",
          reference: 1,
          registeredAt: opensAt,
          submissionCount: 1,
          lastSubmittedAt: new Date(now.getTime() - 5 * 60_000),
          finishesAt: new Date(now.getTime() - 1000),
          validationStatus: "flagged",
          validationFlagCount: 1,
        },
        {
          competitionId: id,
          classId: class24!.id,
          firstName: "Bob",
          lastName: "Pending",
          email: "bob@example.com",
          reference: 2,
          registeredAt: opensAt,
          submissionCount: 0,
        },
      ])
      .returning();

    const [subAda] = await tx
      .insert(model.submissions)
      .values({
        participantId: ada!.id,
        topicId: topic!.id,
        createdAt: new Date(now.getTime() - 5 * 60_000),
      })
      .returning();

    // One active error finding and one overruled finding (which must be ignored).
    await tx.insert(model.validationFindings).values([
      {
        competitionId: id,
        participantId: ada!.id,
        rule: "within_timeframe",
        code: "outside_timeframe",
        severity: "error",
        outcome: "failed",
        topicIds: [topic!.id],
        photoIds: [],
        details: ValidationFindingDetails.cases.outside_timeframe.make({
          taken_at: opensAt.toISOString(),
          window_start: null,
          window_end: null,
        }),
        createdAt: new Date(now.getTime() - 4 * 60_000),
      },
      {
        competitionId: id,
        participantId: ada!.id,
        rule: "missing_exif",
        code: "missing_exif",
        severity: "warning",
        outcome: "failed",
        topicIds: [topic!.id],
        photoIds: [],
        details: ValidationFindingDetails.cases.missing_exif.make({ skipped_rules: [] }),
        overruledAt: now,
        overruledBy: owner.id,
      },
    ]);

    // Peer voting round where Ada voted for two entries (creating a 1-1 tie) and Bob is pending.
    const [round] = await tx
      .insert(model.rounds)
      .values({
        competitionId: id,
        name: "Peer vote",
        position: 1,
        voters: "participants",
        status: "open",
        target: "photo",
        scope: "all",
        shortlistSize: 2,
        ranking: "none",
        openedAt: opensAt,
      })
      .returning();

    const [entry1, entry2] = await tx
      .insert(model.roundEntries)
      .values([
        { roundId: round!.id, participantId: ada!.id, submissionId: subAda!.id, entryNumber: 1, position: 1 },
        { roundId: round!.id, participantId: bob!.id, entryNumber: 2, position: 2 },
      ])
      .returning();

    const [ballotAda] = await tx
      .insert(model.ballots)
      .values({ roundId: round!.id, participantId: ada!.id, submittedAt: now })
      .returning();

    await tx.insert(model.votes).values([
      { ballotId: ballotAda!.id, entryId: entry1!.id },
      { ballotId: ballotAda!.id, entryId: entry2!.id },
    ]);

    const result = await run((s) => s.overview(owner, id));

    expect(result.upload_rate_per_min).toBeGreaterThan(0);
    expect(result.pace.length).toBeGreaterThan(0);
    expect(result.pace.some((bucket) => bucket.uploads === 1 && bucket.errors === 1)).toBe(true);
    expect(result.classes).toEqual([{ id: class24!.id, name: "24h", participants: 2, finished: 1, flag_count: 1 }]);
    expect(result.open_findings_count).toBe(1);
    expect(result.validation_issues).toHaveLength(1);
    expect(result.validation_issues[0]).toMatchObject({
      participant_id: ada!.id,
      reference: 1,
      code: "outside_timeframe",
      severity: "critical",
    });
    expect(result.peer_voting).toEqual({
      round_id: round!.id,
      eligible: 2,
      voted: 1,
      tied_at_top: true,
      top_score: 1,
      pending_voters: [{ id: bob!.id, reference: 2, first_name: "Bob", last_name: "Pending" }],
    });

    const stranger = await createUser(tx, "Stranger");
    expect(await fails((s) => s.overview(stranger, id))).toBe("CompetitionNotFound");
  }));
