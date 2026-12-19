import { expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import * as Layer from "effect/Layer";
import { GUEST_TOKEN_PREFIX } from "../auth/LiveSession.ts";
import { hashToken, newToken } from "../auth/tokens.ts";
import { BallotsService } from "../ballots/service.ts";
import { CompetitionsService } from "../competitions/service.ts";
import * as model from "../db/model.ts";
import { createOrganization, createUser, rolledBack, runner, type Tx } from "../db/testDb.ts";
import type { JurorAssignment } from "../jurors/schemas.ts";
import { JurorsService } from "../jurors/service.ts";
import { LiveService } from "../live/service.ts";
import { ParticipantsService } from "../participants/service.ts";
import { TopicsService } from "../topics/service.ts";
import type { RoundCreate } from "./schemas.ts";
import { RoundsService } from "./service.ts";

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

  const topics = runner(tx, TopicsService, TopicsService.layer);
  const light = await topics.run((t) => t.create(owner, competitionId, "Light"));
  const shadow = await topics.run((t) => t.create(owner, competitionId, "Shadow"));

  let registered = 0;

  const register = async (name: string, group: { classId?: string; divisionId?: string; userId?: string } = {}) => {
    const token = newToken(GUEST_TOKEN_PREFIX);
    registered += 1;

    const [participant] = await tx
      .insert(model.participants)
      .values({
        ...group,
        competitionId,
        firstName: name,
        lastName: "Test",
        email: `${name}-${crypto.randomUUID()}@blikka.test`,
        guestTokenHash: await hashToken(token),
        reference: registered,
        registeredAt: sql`now()`,
      })
      .returning();

    return { ...participant!, caller: { user: null, guestTokens: [token], jurorToken: null } };
  };

  const submit = async (participantId: string, topicId: string) => {
    const [submission] = await tx.insert(model.submissions).values({ participantId, topicId }).returning();

    return submission!.id;
  };

  const rounds = runner(tx, RoundsService, RoundsService.layer);
  const jurors = runner(tx, JurorsService, JurorsService.layer);
  const ballots = runner(tx, BallotsService, BallotsService.layer);
  const live = runner(tx, LiveService, LiveService.layer.pipe(Layer.provide(ParticipantsService.layer)));

  const create = (input: Omit<RoundCreate, "competition_id">) =>
    rounds.run((r) => r.create(owner, { competition_id: competitionId, ...input }));

  const inviteJuror = async (name: string, assignments: ReadonlyArray<JurorAssignment>) => {
    const { juror, token } = await jurors.run((j) =>
      j.invite(owner, {
        competition_id: competitionId,
        name,
        email: `${name.toLowerCase()}@blikka.test`,
        assignments: [...assignments],
      }),
    );

    return { juror, caller: { user: null, guestTokens: [], jurorToken: token } };
  };

  const ballotOf = async (caller: { user: null; guestTokens: ReadonlyArray<string>; jurorToken: string | null }) => {
    const [ballot] = (await ballots.run((b) => b.list(caller, { competition_id: competitionId }))).items;

    return ballot!;
  };

  return {
    owner,
    competitionId,
    light,
    shadow,
    register,
    submit,
    rounds,
    jurors,
    ballots,
    live,
    competitions,
    create,
    inviteJuror,
    ballotOf,
  };
};

test("a round without entries can't open, and open: true creates and opens in one step", () =>
  rolledBack(async (tx) => {
    const { owner, light, shadow, register, submit, rounds, create } = await setup(tx);
    const round = await create({ shortlist_size: 1, voters: "participants" });

    expect(await rounds.fails((r) => r.open(owner, round.id, null))).toBe("RoundHasNoEntries");

    const [ada, bo] = [await register("Ada"), await register("Bo")];
    await submit(ada.id, light.id);
    await submit(bo.id, light.id);
    await submit(bo.id, shadow.id);

    const opened = await rounds.run((r) => r.open(owner, round.id, null));
    expect(opened.entries).toBe(3);
    expect(opened.opens_at).not.toBeNull();
    expect(await rounds.fails((r) => r.open(owner, round.id, null))).toBe("RoundStarted");

    const instant = await create({
      shortlist_size: 1,
      voters: "participants",
      split_by: "topic",
      open: true,
    });

    expect(instant.opens_at).not.toBeNull();
    expect(instant.entries).toBe(3);
  }));

test("a participant votes on everyone else's photos, can replace a single pick, and cannot use jury stars", () =>
  rolledBack(async (tx) => {
    const { owner, light, register, submit, rounds, ballots, create, ballotOf } = await setup(tx);
    const [ada, bo, cy] = [await register("Ada"), await register("Bo"), await register("Cy")];
    const own = await submit(ada.id, light.id);
    const bos = await submit(bo.id, light.id);
    const cys = await submit(cy.id, light.id);
    const round = await create({ shortlist_size: 1, voters: "participants", open: true });

    const ballot = await ballotOf(ada.caller);
    expect(ballot.voters).toBe("participants");
    const { entries, stars } = await ballots.run((b) => b.get(ada.caller, ballot.id));
    expect(entries.map((entry) => entry.id).sort()).toEqual([bos, cys].sort());
    expect(stars).toEqual([]);

    expect(await ballots.fails((b) => b.vote(ada.caller, ballot.id, own, {}))).toBe("EntryNotFound");
    expect(await ballots.fails((b) => b.setStar(ada.caller, ballot.id, bos, 4))).toBe("VoteInvalid");
    expect(await ballots.fails((b) => b.submit(ada.caller, ballot.id))).toBe("BallotIncomplete");

    await ballots.run((b) => b.vote(ada.caller, ballot.id, bos, {}));
    await ballots.run((b) => b.vote(ada.caller, ballot.id, cys, {}));

    const { votes } = await ballots.run((b) => b.get(ada.caller, ballot.id));
    expect(votes.map((vote) => [vote.entry_id, vote.rank])).toEqual([[cys, null]]);

    const submitted = await ballots.run((b) => b.submit(ada.caller, ballot.id));
    expect(submitted.submitted_at).not.toBeNull();

    const results = (await rounds.run((r) => r.results(owner, round.id))).items;
    expect(results[0]?.submission_id).toBe(cys);
    expect(results[0]?.picks).toBe(1);
    expect((await rounds.run((r) => r.get(owner, round.id))).voted).toBe(1);
  }));

test("favorite shortlist enforces size, moves favorite, requires favorite before submit, and stores private juror stars", () =>
  rolledBack(async (tx) => {
    const { owner, light, register, submit, rounds, ballots, create, inviteJuror, ballotOf } = await setup(tx);
    const a = await submit((await register("Ada")).id, light.id);
    const b = await submit((await register("Bo")).id, light.id);
    const c = await submit((await register("Cy")).id, light.id);
    const round = await create({ shortlist_size: 2, ranking: "favorite", voters: "jury", open: true });

    const { caller } = await inviteJuror("Dee", [{ round_id: round.id }]);
    const ballot = await ballotOf(caller);

    // Juror can cull with 1-5 stars privately; stars never affect results.
    await ballots.run((x) => x.setStar(caller, ballot.id, a, 5));
    await ballots.run((x) => x.setStar(caller, ballot.id, b, 3));
    await ballots.run((x) => x.setStar(caller, ballot.id, b, 4));
    await ballots.run((x) => x.clearStar(caller, ballot.id, b));

    const detailWithStars = await ballots.run((x) => x.get(caller, ballot.id));
    expect(detailWithStars.stars).toEqual([{ entry_id: a, stars: 5 }]);

    await ballots.run((x) => x.vote(caller, ballot.id, a, { note: "Great light" }));
    expect(await ballots.fails((x) => x.submit(caller, ballot.id))).toBe("BallotIncomplete");

    await ballots.run((x) => x.vote(caller, ballot.id, b, {}));
    expect(await ballots.fails((x) => x.vote(caller, ballot.id, c, {}))).toBe("VoteLimitReached");

    // Still needs a favorite marked before submitting.
    expect(await ballots.fails((x) => x.submit(caller, ballot.id))).toBe("BallotIncomplete");

    await ballots.run((x) => x.vote(caller, ballot.id, a, { favorite: true }));
    await ballots.run((x) => x.vote(caller, ballot.id, b, { favorite: true }));

    const { votes } = await ballots.run((x) => x.get(caller, ballot.id));
    expect(votes.filter((vote) => vote.rank === 1).map((vote) => vote.entry_id)).toEqual([b]);
    expect(votes.find((vote) => vote.entry_id === a)?.note).toBe("Great light");

    const submitted = await ballots.run((x) => x.submit(caller, ballot.id));
    expect(submitted.submitted_at).not.toBeNull();

    const results = (await rounds.run((r) => r.results(owner, round.id))).items;
    expect(results.map((result) => [result.submission_id, result.top_picks, result.picks])).toEqual([
      [b, 1, 1],
      [a, 0, 1],
      [c, 0, 0],
    ]);
  }));

test("ranked shortlist assigns sequential ranks, supports reordering, compacts on unvote, and requires full size", () =>
  rolledBack(async (tx) => {
    const { owner, light, register, submit, rounds, ballots, create, inviteJuror, ballotOf } = await setup(tx);
    const a = await submit((await register("Ada")).id, light.id);
    const b = await submit((await register("Bo")).id, light.id);
    const c = await submit((await register("Cy")).id, light.id);
    const round = await create({ shortlist_size: 3, ranking: "ranked", voters: "jury", open: true });

    const { caller } = await inviteJuror("Dee", [{ round_id: round.id }]);
    const ballot = await ballotOf(caller);

    expect(await ballots.fails((x) => x.vote(caller, ballot.id, a, { favorite: true }))).toBe("VoteInvalid");

    await ballots.run((x) => x.vote(caller, ballot.id, a, {}));
    await ballots.run((x) => x.vote(caller, ballot.id, b, {}));
    await ballots.run((x) => x.vote(caller, ballot.id, c, {}));

    const initial = (await ballots.run((x) => x.get(caller, ballot.id))).votes;
    expect(initial.map((v) => [v.entry_id, v.rank])).toEqual([
      [a, 1],
      [b, 2],
      [c, 3],
    ]);

    // Reorder to c (#1), a (#2), b (#3).
    const reordered = await ballots.run((x) => x.reorder(caller, ballot.id, [c, a, b]));
    expect(reordered.items.map((v) => [v.entry_id, v.rank])).toEqual([
      [c, 1],
      [a, 2],
      [b, 3],
    ]);

    // Invalid reorder rejected.
    expect(await ballots.fails((x) => x.reorder(caller, ballot.id, [c, a]))).toBe("VoteInvalid");

    // Removing #2 (a) compacts b to #2.
    await ballots.run((x) => x.unvote(caller, ballot.id, a));
    const compacted = (await ballots.run((x) => x.get(caller, ballot.id))).votes;
    expect(compacted.map((v) => [v.entry_id, v.rank])).toEqual([
      [c, 1],
      [b, 2],
    ]);

    expect(await ballots.fails((x) => x.submit(caller, ballot.id))).toBe("BallotIncomplete");

    await ballots.run((x) => x.vote(caller, ballot.id, a, {}));
    expect((await ballots.run((x) => x.submit(caller, ballot.id))).submitted_at).not.toBeNull();

    const results = (await rounds.run((r) => r.results(owner, round.id))).items;
    expect(results[0]?.submission_id).toBe(c);
    expect(results[0]?.juror_votes[0]?.rank).toBe(1);
  }));

test("submit caps required picks at available entry count when fewer entries exist than shortlist_size", () =>
  rolledBack(async (tx) => {
    const { light, register, submit, ballots, create, inviteJuror, ballotOf } = await setup(tx);
    const a = await submit((await register("Ada")).id, light.id);
    const b = await submit((await register("Bo")).id, light.id);
    const round = await create({ shortlist_size: 10, ranking: "ranked", voters: "jury", open: true });

    const { caller } = await inviteJuror("Dee", [{ round_id: round.id }]);
    const ballot = await ballotOf(caller);

    await ballots.run((x) => x.vote(caller, ballot.id, a, {}));
    expect(await ballots.fails((x) => x.submit(caller, ballot.id))).toBe("BallotIncomplete");

    await ballots.run((x) => x.vote(caller, ballot.id, b, {}));
    expect((await ballots.run((x) => x.submit(caller, ballot.id))).submitted_at).not.toBeNull();
  }));

test("one juror gets one link across split topic and series rounds, and assignments can be updated", () =>
  rolledBack(async (tx) => {
    const { owner, competitionId, light, shadow, register, submit, rounds, jurors, ballots, create, inviteJuror } =
      await setup(tx);

    const [class8] = await tx
      .insert(model.classes)
      .values({ competitionId, name: "8 hours", firstPosition: 1, topicCount: 2 })
      .returning();

    const ada = await register("Ada", { classId: class8!.id });
    const bo = await register("Bo", { classId: class8!.id });
    const adaLight = await submit(ada.id, light.id);
    const boLight = await submit(bo.id, light.id);
    const adaShadow = await submit(ada.id, shadow.id);

    const topicJury = await create({
      target: "photo",
      split_by: "topic",
      shortlist_size: 10,
      ranking: "favorite",
      voters: "jury",
      open: true,
    });

    const seriesJury = await create({
      target: "series",
      split_by: "class",
      shortlist_size: 10,
      ranking: "favorite",
      voters: "jury",
      open: true,
    });

    const dee = await inviteJuror("Dee", [
      { round_id: topicJury.id, topic_id: light.id },
      { round_id: topicJury.id, topic_id: shadow.id },
      { round_id: seriesJury.id, class_id: class8!.id },
    ]);

    expect(dee.juror.ballots).toHaveLength(3);

    const deeBallots = (await ballots.run((b) => b.list(dee.caller))).items;
    expect(deeBallots).toHaveLength(3);

    const lightBallot = deeBallots.find((b) => b.topic_id === light.id)!;
    const shadowBallot = deeBallots.find((b) => b.topic_id === shadow.id)!;
    const seriesBallot = deeBallots.find((b) => b.class_id === class8!.id)!;

    expect(lightBallot.topic_name).toBe("Light");
    expect(seriesBallot.class_name).toBe("8 hours");

    const lightDetail = await ballots.run((b) => b.get(dee.caller, lightBallot.id));
    expect(lightDetail.entries.map((e) => e.id).sort()).toEqual([adaLight, boLight].sort());

    const shadowDetail = await ballots.run((b) => b.get(dee.caller, shadowBallot.id));
    expect(shadowDetail.entries.map((e) => e.id)).toEqual([adaShadow]);

    expect(await ballots.fails((b) => b.vote(dee.caller, lightBallot.id, adaShadow, {}))).toBe("EntryNotFound");

    await ballots.run((b) => b.vote(dee.caller, lightBallot.id, adaLight, { favorite: true }));
    await ballots.run((b) => b.vote(dee.caller, shadowBallot.id, adaShadow, {}));
    await ballots.run((b) => b.vote(dee.caller, seriesBallot.id, ada.id, { favorite: true }));

    const lightResults = (await rounds.run((r) => r.results(owner, topicJury.id, { topic_id: light.id }))).items;
    expect(lightResults.map((r) => [r.submission_id, r.picks, r.top_picks])).toEqual([
      [adaLight, 1, 1],
      [boLight, 0, 0],
    ]);

    const shadowResults = (await rounds.run((r) => r.results(owner, topicJury.id, { topic_id: shadow.id }))).items;
    expect(shadowResults.map((r) => [r.submission_id, r.picks])).toEqual([[adaShadow, 1]]);

    const updated = await jurors.run((j) =>
      j.update(owner, dee.juror.id, {
        assignments: [
          { round_id: topicJury.id, topic_id: light.id },
          { round_id: seriesJury.id, class_id: class8!.id },
        ],
      }),
    );

    expect(updated.ballots).toHaveLength(2);
    expect((await ballots.run((b) => b.list(dee.caller))).items).toHaveLength(2);
    expect(await ballots.fails((b) => b.get(dee.caller, shadowBallot.id))).toBe("BallotNotFound");

    await jurors.run((j) =>
      j.update(owner, dee.juror.id, {
        assignments: [
          { round_id: topicJury.id, topic_id: light.id },
          { round_id: topicJury.id, topic_id: shadow.id },
          { round_id: seriesJury.id, class_id: class8!.id },
        ],
      }),
    );
    expect((await ballots.run((b) => b.list(dee.caller))).items).toHaveLength(3);
  }));

test("a removed juror loses all ballots and their votes stop counting", () =>
  rolledBack(async (tx) => {
    const { owner, competitionId, light, register, submit, rounds, jurors, ballots, create, inviteJuror, ballotOf } =
      await setup(tx);

    const a = await submit((await register("Ada")).id, light.id);
    const round = await create({ shortlist_size: 1, voters: "jury", open: true });
    const dee = await inviteJuror("Dee", [{ round_id: round.id }]);
    const ballot = await ballotOf(dee.caller);
    await ballots.run((x) => x.vote(dee.caller, ballot.id, a, {}));

    expect(
      await jurors.fails((j) =>
        j.invite(owner, {
          competition_id: competitionId,
          name: "Dee",
          email: "dee@blikka.test",
          assignments: [{ round_id: round.id }],
        }),
      ),
    ).toBe("JurorAlreadyInvited");

    await jurors.run((j) => j.revoke(owner, dee.juror.id));

    expect((await ballots.run((x) => x.list(dee.caller))).items).toEqual([]);
    expect(await ballots.fails((x) => x.get(dee.caller, ballot.id))).toBe("BallotNotFound");
    expect((await rounds.run((r) => r.results(owner, round.id))).items[0]?.picks).toBe(0);
  }));

test("follow-up rounds auto-close non-split source rounds, preserve split source rounds, and record origin slice", () =>
  rolledBack(async (tx) => {
    const { owner, light, shadow, register, submit, rounds, ballots, create, ballotOf } = await setup(tx);
    const ada = await register("Ada");
    const a = await submit(ada.id, light.id);
    const b = await submit((await register("Bo")).id, light.id);
    const c = await submit((await register("Cy")).id, shadow.id);

    // Whole round auto-closes when a follow-up round is created from it.
    const whole = await create({ shortlist_size: 1, voters: "participants", open: true });
    const adaBallot = await ballotOf(ada.caller);

    const followUp = await create({
      shortlist_size: 1,
      voters: "jury",
      source_round_id: whole.id,
      entry_ids: [b, c],
    });

    expect(followUp.entries).toBe(2);
    expect((await rounds.run((r) => r.get(owner, whole.id))).closes_at).not.toBeNull();
    expect(await ballots.fails((x) => x.vote(ada.caller, adaBallot.id, b, {}))).toBe("RoundNotOpen");

    // Split round stays open when a single-topic follow-up is created.
    const split = await create({
      shortlist_size: 5,
      ranking: "favorite",
      voters: "jury",
      split_by: "topic",
      open: true,
    });

    const topicFollowUp = await create({
      shortlist_size: 1,
      voters: "jury",
      source_round_id: split.id,
      topic_id: light.id,
      entry_ids: [a, b],
    });

    expect(topicFollowUp.topic_id).toBe(light.id);
    expect(topicFollowUp.entries).toBe(2);
    expect((await rounds.run((r) => r.get(owner, split.id))).closes_at).toBeNull();

    // Entry from another topic fails validation against the topic slice.
    expect(
      await rounds.fails((r) =>
        r.create(owner, {
          competition_id: split.competition_id,
          shortlist_size: 1,
          voters: "jury",
          source_round_id: split.id,
          topic_id: light.id,
          entry_ids: [a, c],
        }),
      ),
    ).toBe("RoundEntriesInvalid");
  }));

test("outsiders see no rounds or jurors and can't create, open or invite", () =>
  rolledBack(async (tx) => {
    const { competitionId, rounds, jurors, create } = await setup(tx);
    const round = await create({ shortlist_size: 1, voters: "jury" });
    const stranger = await createUser(tx, "Stranger");

    expect((await rounds.run((r) => r.list(stranger, { competition_id: competitionId }))).items).toEqual([]);
    expect((await jurors.run((j) => j.list(stranger, { competition_id: competitionId }))).items).toEqual([]);
    expect(await rounds.fails((r) => r.get(stranger, round.id))).toBe("RoundNotFound");
    expect(await rounds.fails((r) => r.open(stranger, round.id, null))).toBe("RoundNotFound");
    expect(
      await rounds.fails((r) =>
        r.create(stranger, { competition_id: competitionId, shortlist_size: 1, voters: "jury" }),
      ),
    ).toBe("CompetitionNotFound");
    expect(
      await jurors.fails((j) =>
        j.invite(stranger, {
          competition_id: competitionId,
          name: "Eve",
          email: "eve@blikka.test",
          assignments: [{ round_id: round.id }],
        }),
      ),
    ).toBe("CompetitionNotFound");
  }));

test("draft rounds can be edited, and started rounds reject structural edits", () =>
  rolledBack(async (tx) => {
    const { owner, light, register, submit, rounds, create } = await setup(tx);
    await submit((await register("Ada")).id, light.id);

    const draft = await create({ shortlist_size: 10, ranking: "favorite", voters: "jury", split_by: "none" });

    const edited = await rounds.run((r) =>
      r.update(owner, draft.id, {
        split_by: "topic",
        shortlist_size: 5,
        ranking: "ranked",
      }),
    );

    expect(edited).toMatchObject({ split_by: "topic", shortlist_size: 5, ranking: "ranked" });

    // Dropping shortlist_size to 1 resets ranking to none when ranking is omitted.
    const single = await rounds.run((r) => r.update(owner, draft.id, { shortlist_size: 1 }));
    expect(single).toMatchObject({ shortlist_size: 1, ranking: "none" });

    await rounds.run((r) => r.open(owner, draft.id, null));
    expect(await rounds.fails((r) => r.update(owner, draft.id, { shortlist_size: 5 }))).toBe("RoundStarted");
  }));

test("normal rounds reject direct topic/class/division filters and ranking on size 1", () =>
  rolledBack(async (tx) => {
    const { owner, competitionId, light, rounds } = await setup(tx);

    expect(
      await rounds.fails((r) =>
        r.create(owner, {
          competition_id: competitionId,
          shortlist_size: 1,
          ranking: "favorite",
          voters: "jury",
        }),
      ),
    ).toBe("RoundEntriesInvalid");

    expect(
      await rounds.fails((r) =>
        r.create(owner, {
          competition_id: competitionId,
          shortlist_size: 5,
          ranking: "favorite",
          voters: "jury",
          topic_id: light.id,
        }),
      ),
    ).toBe("RoundEntriesInvalid");
  }));

test("a juror's link works before the round opens, shows nothing to vote on, and opens only its own ballot", () =>
  rolledBack(async (tx) => {
    const { owner, light, register, submit, rounds, ballots, create, inviteJuror } = await setup(tx);
    const ada = await register("Ada");
    await submit(ada.id, light.id);
    await submit((await register("Bo")).id, light.id);
    const jury = await create({ shortlist_size: 1, voters: "jury" });
    const dee = await inviteJuror("Dee", [{ round_id: jury.id }]);

    const [draft] = (await ballots.run((b) => b.list(dee.caller))).items;
    expect(draft).toMatchObject({ round_id: jury.id, opens_at: null });
    expect((await ballots.run((b) => b.get(dee.caller, draft!.id))).entries).toEqual([]);
    expect(await ballots.fails((b) => b.vote(dee.caller, draft!.id, crypto.randomUUID(), {}))).toBe("RoundNotOpen");

    const peer = await create({ shortlist_size: 1, voters: "participants", open: true });
    await rounds.run((r) => r.open(owner, jury.id, null));

    const both = { ...dee.caller, guestTokens: ada.caller.guestTokens };
    expect((await ballots.run((b) => b.list(both))).items.map((ballot) => ballot.round_id)).toEqual([jury.id]);
    expect((await ballots.run((b) => b.list(ada.caller))).items.map((ballot) => ballot.round_id)).toEqual([peer.id]);

    const { entries } = await ballots.run((b) => b.get(dee.caller, draft!.id));
    const results = (await rounds.run((r) => r.results(owner, jury.id))).items;
    expect(entries.map((entry) => [entry.photos[0]!.submission_id, entry.number])).toEqual(
      results.map((result) => [result.submission_id!, result.number]),
    );
  }));

test("closing and reopening a round; a submitted ballot takes no more changes", () =>
  rolledBack(async (tx) => {
    const { owner, light, register, submit, rounds, ballots, create, inviteJuror, ballotOf } = await setup(tx);
    const a = await submit((await register("Ada")).id, light.id);
    const b = await submit((await register("Bo")).id, light.id);
    const round = await create({ shortlist_size: 1, voters: "jury" });

    expect(await rounds.fails((r) => r.update(owner, round.id, { closes_at: new Date(Date.now() + 60_000) }))).toBe(
      "RoundWindowInvalid",
    );
    expect(await rounds.fails((r) => r.open(owner, round.id, new Date(Date.now() - 1000)))).toBe("RoundWindowInvalid");

    const opened = await rounds.run((r) => r.open(owner, round.id, new Date(Date.now() + 60_000)));
    expect(opened.closes_at).not.toBeNull();

    const { caller } = await inviteJuror("Dee", [{ round_id: round.id }]);
    const ballot = await ballotOf(caller);
    await ballots.run((x) => x.vote(caller, ballot.id, a, {}));

    await tx
      .update(model.rounds)
      .set({ opensAt: sql`now() - interval '1 hour'` })
      .where(eq(model.rounds.id, round.id));
    await rounds.run((r) => r.update(owner, round.id, { closes_at: new Date(Date.now() - 1000) }));
    expect(await ballots.fails((x) => x.vote(caller, ballot.id, b, {}))).toBe("RoundNotOpen");
    expect(await ballots.fails((x) => x.unvote(caller, ballot.id, a))).toBe("RoundNotOpen");
    expect(await ballots.fails((x) => x.submit(caller, ballot.id))).toBe("RoundNotOpen");

    const reopened = await rounds.run((r) => r.update(owner, round.id, { closes_at: null }));
    expect(reopened).toMatchObject({ closes_at: null, voted: 1 });

    await ballots.run((x) => x.vote(caller, ballot.id, a, {}));
    expect((await ballots.run((x) => x.submit(caller, ballot.id))).submitted_at).not.toBeNull();
    expect(await ballots.fails((x) => x.vote(caller, ballot.id, b, {}))).toBe("BallotSubmitted");
    expect(await ballots.fails((x) => x.unvote(caller, ballot.id, a))).toBe("BallotSubmitted");

    const results = (await rounds.run((r) => r.results(owner, round.id))).items;
    expect(results.map((result) => [result.submission_id, result.picks])).toEqual([
      [a, 1],
      [b, 0],
    ]);
  }));

test("someone who registers after a peer vote opens can vote, and a deleted participant's photo and votes are left out", () =>
  rolledBack(async (tx) => {
    const { owner, competitionId, light, register, submit, rounds, ballots, live, competitions, create, ballotOf } =
      await setup(tx);

    await competitions.run((c) => c.publish(owner, competitionId));
    const ada = await register("Ada");
    const a = await submit(ada.id, light.id);
    const b = await submit((await register("Bo")).id, light.id);
    const c = await submit((await register("Cy")).id, light.id);

    const round = await create({
      shortlist_size: 1,
      voters: "participants",
      open: true,
    });

    const user = await createUser(tx, "Dee");
    await live.run((l) => l.register(user, competitionId, {}));
    const dee = { user, guestTokens: [], jurorToken: null };
    const [late] = (await ballots.run((x) => x.list(dee))).items;
    await ballots.run((x) => x.vote(dee, late!.id, a, {}));

    const adas = await ballotOf(ada.caller);
    await ballots.run((x) => x.vote(ada.caller, adas.id, b, {}));
    expect((await rounds.run((r) => r.get(owner, round.id))).voted).toBe(2);

    await tx.update(model.participants).set({ deletedAt: new Date() }).where(eq(model.participants.id, ada.id));

    expect((await ballots.run((x) => x.list(ada.caller))).items).toEqual([]);
    const after = await ballots.run((x) => x.get(dee, late!.id));
    expect(after.entries.map((entry) => entry.id).sort()).toEqual([b, c].sort());
    expect(await ballots.fails((x) => x.vote(dee, late!.id, a, {}))).toBe("EntryNotFound");

    const results = (await rounds.run((r) => r.results(owner, round.id))).items;

    const byId = (left: readonly [string | null, number], right: readonly [string | null, number]) =>
      (left[0] ?? "").localeCompare(right[0] ?? "");

    expect(
      results.map((result): readonly [string | null, number] => [result.submission_id, result.picks]).sort(byId),
    ).toEqual(
      (
        [
          [b, 0],
          [c, 0],
        ] as const
      )
        .slice()
        .sort(byId),
    );
    expect((await rounds.run((r) => r.get(owner, round.id))).voted).toBe(1);

    const stranger = { user: await createUser(tx, "Stranger"), guestTokens: [], jurorToken: null };
    expect((await ballots.run((x) => x.list(stranger))).items).toEqual([]);
    expect(await ballots.fails((x) => x.get(stranger, late!.id))).toBe("BallotNotFound");
    expect((await ballots.run((x) => x.list({ user: null, guestTokens: [], jurorToken: null }))).items).toEqual([]);
  }));

test("a deleted round is gone for the organizer and for its jurors", () =>
  rolledBack(async (tx) => {
    const { owner, competitionId, light, register, submit, rounds, ballots, create, inviteJuror, ballotOf } =
      await setup(tx);

    await submit((await register("Ada")).id, light.id);
    const round = await create({ shortlist_size: 1, voters: "jury", open: true });
    const { caller } = await inviteJuror("Dee", [{ round_id: round.id }]);
    const ballot = await ballotOf(caller);

    await rounds.run((r) => r.remove(owner, round.id));

    expect((await rounds.run((r) => r.list(owner, { competition_id: competitionId }))).items).toEqual([]);
    expect(await rounds.fails((r) => r.results(owner, round.id))).toBe("RoundNotFound");
    expect(await ballots.fails((x) => x.get(caller, ballot.id))).toBe("BallotNotFound");
  }));

test("a new link replaces a juror's old one, and only a jury round takes jurors", () =>
  rolledBack(async (tx) => {
    const { owner, competitionId, light, register, submit, jurors, ballots, create, inviteJuror } = await setup(tx);

    const a = await submit((await register("Ada")).id, light.id);
    const round = await create({ shortlist_size: 1, voters: "jury", open: true });
    const dee = await inviteJuror("Dee", [{ round_id: round.id }]);
    const [ballot] = (await ballots.run((x) => x.list(dee.caller))).items;
    await ballots.run((x) => x.vote(dee.caller, ballot!.id, a, {}));

    const renewed = await jurors.run((j) => j.renewToken(owner, dee.juror.id));
    expect((await ballots.run((x) => x.list(dee.caller))).items).toEqual([]);
    expect((await ballots.run((x) => x.list({ ...dee.caller, jurorToken: renewed.token }))).items).toMatchObject([
      { id: ballot!.id, votes: 1 },
    ]);
    expect((await jurors.run((j) => j.list(owner, { competition_id: competitionId }))).items).toMatchObject([
      {
        id: dee.juror.id,
        name: "Dee",
        email: "dee@blikka.test",
        ballots: [{ id: ballot!.id, votes: 1, submitted_at: null }],
      },
    ]);

    const peer = await create({ shortlist_size: 1, voters: "participants" });
    expect(
      await jurors.fails((j) =>
        j.invite(owner, {
          competition_id: competitionId,
          name: "Eve",
          email: "eve@blikka.test",
          assignments: [{ round_id: peer.id }],
        }),
      ),
    ).toBe("NotJuryRound");

    await jurors.run((j) => j.revoke(owner, dee.juror.id));
    await jurors.run((j) =>
      j.invite(owner, {
        competition_id: competitionId,
        name: "Dee",
        email: "Dee@blikka.test",
        assignments: [{ round_id: round.id }],
      }),
    );
    expect(
      (await jurors.run((j) => j.list(owner, { competition_id: competitionId }))).items.map(
        (juror) => juror.ballots[0]?.votes,
      ),
    ).toEqual([0]);
  }));

test("a series round judges each participant's photos together, split by class, and supports follow-up rounds", () =>
  rolledBack(async (tx) => {
    const { owner, competitionId, light, shadow, register, submit, rounds, ballots, create, inviteJuror, ballotOf } =
      await setup(tx);

    const [class8] = await tx
      .insert(model.classes)
      .values({ competitionId, name: "8 hours", firstPosition: 1, topicCount: 2 })
      .returning();

    const [class24] = await tx
      .insert(model.classes)
      .values({ competitionId, name: "24 hours", firstPosition: 1, topicCount: 2 })
      .returning();

    expect(
      await rounds.fails((r) =>
        r.create(owner, {
          competition_id: competitionId,
          target: "series",
          split_by: "topic",
          shortlist_size: 5,
          ranking: "favorite",
          voters: "jury",
        }),
      ),
    ).toBe("RoundEntriesInvalid");

    const ada = await register("Ada", { classId: class8!.id });
    const bo = await register("Bo", { classId: class8!.id });
    const empty = await register("NoPhotos", { classId: class8!.id });
    const cy = await register("Cy", { classId: class24!.id });
    expect(empty.id).toBeTruthy();

    const adaLight = await submit(ada.id, light.id);
    const adaShadow = await submit(ada.id, shadow.id);
    const boLight = await submit(bo.id, light.id);
    await submit(cy.id, light.id);

    const seriesRound = await create({
      target: "series",
      split_by: "class",
      shortlist_size: 5,
      ranking: "favorite",
      voters: "jury",
      open: true,
    });

    expect(seriesRound.target).toBe("series");
    expect(seriesRound.entries).toBe(3);

    const dee = await inviteJuror("Dee", [{ round_id: seriesRound.id, class_id: class8!.id }]);
    const ballot = await ballotOf(dee.caller);
    expect(ballot.target).toBe("series");

    const detail = await ballots.run((b) => b.get(dee.caller, ballot.id));
    expect(detail.entries).toHaveLength(2);

    const adaEntry = detail.entries.find((e) => e.id === ada.id)!;
    const boEntry = detail.entries.find((e) => e.id === bo.id)!;
    expect(adaEntry.photos.map((p) => [p.submission_id, p.topic_position])).toEqual([
      [adaLight, 1],
      [adaShadow, 2],
    ]);
    expect(boEntry.photos.map((p) => p.submission_id)).toEqual([boLight]);

    await ballots.run((b) => b.vote(dee.caller, ballot.id, adaEntry.id, { favorite: true }));
    await ballots.run((b) => b.vote(dee.caller, ballot.id, boEntry.id, {}));

    const results = (await rounds.run((r) => r.results(owner, seriesRound.id, { class_id: class8!.id }))).items;
    expect(
      results.map((r) => ({
        participant_id: r.participant_id,
        submission_id: r.submission_id,
        photo_count: r.photo_count,
        picks: r.picks,
        top_picks: r.top_picks,
      })),
    ).toEqual([
      { participant_id: ada.id, submission_id: null, photo_count: 2, picks: 1, top_picks: 1 },
      { participant_id: bo.id, submission_id: null, photo_count: 1, picks: 1, top_picks: 0 },
    ]);

    const followUp = await create({
      shortlist_size: 1,
      voters: "jury",
      source_round_id: seriesRound.id,
      class_id: class8!.id,
      entry_ids: [adaEntry.id, boEntry.id],
    });

    expect(followUp.target).toBe("series");
    expect(followUp.class_id).toBe(class8!.id);
    expect(followUp.entries).toBe(2);
  }));

test("createBatch inserts split topic and series rounds atomically", () =>
  rolledBack(async (tx) => {
    const { owner, competitionId, rounds } = await setup(tx);

    const batch = await rounds.run((r) =>
      r.createBatch(owner, {
        competition_id: competitionId,
        rounds: [
          { target: "photo", split_by: "topic", shortlist_size: 10, ranking: "favorite", voters: "jury" },
          { target: "series", split_by: "class", shortlist_size: 10, ranking: "ranked", voters: "jury" },
        ],
      }),
    );

    expect(batch.items).toHaveLength(2);
    expect(batch.items.map((item) => [item.target, item.split_by, item.shortlist_size, item.ranking])).toEqual([
      ["photo", "topic", 10, "favorite"],
      ["series", "class", 10, "ranked"],
    ]);

    expect(
      await rounds.fails((r) =>
        r.createBatch(owner, {
          competition_id: competitionId,
          rounds: [{ target: "series", split_by: "topic", shortlist_size: 5, ranking: "favorite", voters: "jury" }],
        }),
      ),
    ).toBe("RoundEntriesInvalid");
  }));

test("soft-deleting a voted participant prunes orphaned votes, compacts ranks, and lets the juror replace and submit", () =>
  rolledBack(async (tx) => {
    const { light, register, submit, create, inviteJuror, ballotOf, ballots } = await setup(tx);

    const ada = await register("Ada");
    const bo = await register("Bo");
    const cy = await register("Cy");
    const a = await submit(ada.id, light.id);
    const b = await submit(bo.id, light.id);
    const c = await submit(cy.id, light.id);

    const round = await create({ shortlist_size: 2, ranking: "ranked", voters: "jury", open: true });
    const { caller } = await inviteJuror("Jury", [{ round_id: round.id }]);
    const ballot = await ballotOf(caller);

    await ballots.run((s) => s.vote(caller, ballot.id, a, {}));
    await ballots.run((s) => s.vote(caller, ballot.id, b, {}));

    // Soft-delete Ada after her photo was ranked #1.
    await tx
      .update(model.participants)
      .set({ deletedAt: sql`now()` })
      .where(eq(model.participants.id, ada.id));

    const afterDelete = await ballots.run((s) => s.get(caller, ballot.id));

    expect(afterDelete.entries.map((entry) => entry.id).sort()).toEqual([b, c].sort());
    expect(afterDelete.votes.map((vote) => vote.entry_id)).toEqual([b]);

    // Submitting with only 1 live pick fails BallotIncomplete (pruning orphaned vote + compacting rank).
    expect(await ballots.fails((s) => s.submit(caller, ballot.id))).toBe("BallotIncomplete");

    // Juror can pick Cy to fill slot #2 without hitting VoteLimitReached, reorder, and submit.
    const added = await ballots.run((s) => s.vote(caller, ballot.id, c, {}));

    expect(added.rank).toBe(2);

    const reordered = await ballots.run((s) => s.reorder(caller, ballot.id, [c, b]));

    expect(reordered.items.map((item) => [item.entry_id, item.rank])).toEqual([
      [c, 1],
      [b, 2],
    ]);

    const submitted = await ballots.run((s) => s.submit(caller, ballot.id));

    expect(submitted.submitted_at).not.toBeNull();
    expect(submitted.votes).toBe(2);
  }));

test("follow-up round rejects conflicting slice refs on Round 3 and target changes on draft follow-ups", () =>
  rolledBack(async (tx) => {
    const { owner, competitionId, light, register, submit, create, rounds } = await setup(tx);

    const [classA] = await tx
      .insert(model.classes)
      .values({ competitionId, name: "8 hours", firstPosition: 1, topicCount: 2 })
      .returning();

    const ada = await register("Ada", { classId: classA!.id });
    const bo = await register("Bo", { classId: classA!.id });
    const a = await submit(ada.id, light.id);
    const b = await submit(bo.id, light.id);

    const round1 = await create({
      shortlist_size: 2,
      ranking: "none",
      voters: "jury",
      split_by: "topic",
      open: true,
    });

    const round2 = await create({
      shortlist_size: 1,
      voters: "jury",
      source_round_id: round1.id,
      topic_id: light.id,
      entry_ids: [a, b],
    });

    // Draft follow-up cannot change target away from source.
    expect(await rounds.fails((r) => r.update(owner, round2.id, { target: "series" }))).toBe("RoundEntriesInvalid");

    // Round 3 inheriting topic_id from Round 2 cannot also attach class_id.
    expect(
      await rounds.fails((r) =>
        r.create(owner, {
          competition_id: competitionId,
          shortlist_size: 1,
          voters: "jury",
          source_round_id: round2.id,
          class_id: classA!.id,
          entry_ids: [a, b],
        }),
      ),
    ).toBe("RoundEntriesInvalid");
  }));
