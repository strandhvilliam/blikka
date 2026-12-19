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

  const close = (roundId: string) =>
    tx
      .update(model.rounds)
      .set({ opensAt: sql`now() - interval '2 hours'`, closesAt: sql`now() - interval '1 hour'` })
      .where(eq(model.rounds.id, roundId));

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
    close,
    ballotOf,
  };
};

const peerVote = { method: "pick", max_votes: 1, favorite: false } as const;
const shortlistRules = { method: "pick", max_votes: 10, favorite: true } as const;
const stars = { method: "rating", scale: 5, favorite: false } as const;
const starsWithFavorite = { method: "rating", scale: 5, favorite: true } as const;

test("a round without entries can't open, and open: true creates and opens in one step", () =>
  rolledBack(async (tx) => {
    const { owner, light, shadow, register, submit, rounds, create } = await setup(tx);
    const round = await create({ name: "Light vote", rules: peerVote, voters: "participants", topic_id: light.id });

    expect(await rounds.fails((r) => r.open(owner, round.id, null))).toBe("RoundHasNoEntries");

    const [ada, bo] = [await register("Ada"), await register("Bo")];
    await submit(ada.id, light.id);
    await submit(bo.id, light.id);
    await submit(bo.id, shadow.id);

    const opened = await rounds.run((r) => r.open(owner, round.id, null));
    expect(opened.entries).toBe(2);
    expect(opened.opens_at).not.toBeNull();
    expect(await rounds.fails((r) => r.open(owner, round.id, null))).toBe("RoundStarted");

    const instant = await create({
      name: "Instant vote",
      rules: peerVote,
      voters: "participants",
      topic_id: light.id,
      open: true,
    });

    expect(instant.opens_at).not.toBeNull();
    expect(instant.entries).toBe(2);
  }));

test("a participant votes on everyone else's photos, and a new pick replaces the old one", () =>
  rolledBack(async (tx) => {
    const { owner, light, register, submit, rounds, ballots, create, ballotOf } = await setup(tx);
    const [ada, bo, cy] = [await register("Ada"), await register("Bo"), await register("Cy")];
    const own = await submit(ada.id, light.id);
    const bos = await submit(bo.id, light.id);
    const cys = await submit(cy.id, light.id);
    const round = await create({ name: "Peer vote", rules: peerVote, voters: "participants", open: true });

    const ballot = await ballotOf(ada.caller);
    const { entries } = await ballots.run((b) => b.get(ada.caller, ballot.id));
    expect(entries.map((entry) => entry.id).sort()).toEqual([bos, cys].sort());

    expect(await ballots.fails((b) => b.vote(ada.caller, ballot.id, own, {}))).toBe("EntryNotFound");

    await ballots.run((b) => b.vote(ada.caller, ballot.id, bos, {}));
    await ballots.run((b) => b.vote(ada.caller, ballot.id, cys, {}));

    const { votes } = await ballots.run((b) => b.get(ada.caller, ballot.id));
    expect(votes.map((vote) => vote.entry_id)).toEqual([cys]);

    const results = (await rounds.run((r) => r.results(owner, round.id))).items;
    expect(results.find((result) => result.rank === 1)?.submission_id).toBe(cys);
    expect((await rounds.run((r) => r.get(owner, round.id))).voted).toBe(1);
  }));

test("a juror can't pick more than max_votes, and marking a favorite moves it", () =>
  rolledBack(async (tx) => {
    const { owner, light, register, submit, rounds, ballots, create, inviteJuror, ballotOf } = await setup(tx);
    const a = await submit((await register("Ada")).id, light.id);
    const b = await submit((await register("Bo")).id, light.id);
    const c = await submit((await register("Cy")).id, light.id);
    const shortlist = { method: "pick", max_votes: 2, favorite: true } as const;
    const round = await create({ name: "Shortlist", rules: shortlist, voters: "jury", open: true });

    const { caller } = await inviteJuror("Dee", [{ round_id: round.id }]);
    const ballot = await ballotOf(caller);

    await ballots.run((x) => x.vote(caller, ballot.id, a, {}));
    await ballots.run((x) => x.vote(caller, ballot.id, b, {}));
    expect(await ballots.fails((x) => x.vote(caller, ballot.id, c, {}))).toBe("VoteLimitReached");

    await ballots.run((x) => x.vote(caller, ballot.id, a, { favorite: true }));
    await ballots.run((x) => x.vote(caller, ballot.id, b, { favorite: true }));

    const { votes } = await ballots.run((x) => x.get(caller, ballot.id));
    expect(votes.filter((vote) => vote.favorite).map((vote) => vote.entry_id)).toEqual([b]);

    const results = (await rounds.run((r) => r.results(owner, round.id))).items;
    expect(results.find((result) => result.rank === 1)?.submission_id).toBe(b);
  }));

test("ratings stay within the scale, and results rank by average", () =>
  rolledBack(async (tx) => {
    const { owner, light, register, submit, rounds, ballots, create, inviteJuror, ballotOf } = await setup(tx);
    const a = await submit((await register("Ada")).id, light.id);
    const b = await submit((await register("Bo")).id, light.id);
    const round = await create({ name: "Jury", rules: stars, voters: "jury", open: true });
    const dee = await inviteJuror("Dee", [{ round_id: round.id }]);
    const eli = await inviteJuror("Eli", [{ round_id: round.id }]);
    const deeBallot = await ballotOf(dee.caller);
    const eliBallot = await ballotOf(eli.caller);

    expect(await ballots.fails((x) => x.vote(dee.caller, deeBallot.id, a, { value: 6 }))).toBe("VoteInvalid");

    await ballots.run((x) => x.vote(dee.caller, deeBallot.id, a, { value: 3 }));
    await ballots.run((x) => x.vote(eli.caller, eliBallot.id, a, { value: 4 }));
    await ballots.run((x) => x.vote(dee.caller, deeBallot.id, b, { value: 5 }));

    const results = (await rounds.run((r) => r.results(owner, round.id))).items;
    expect(results.map((result) => [result.submission_id, result.average, result.votes, result.rank])).toEqual([
      [b, 5, 1, 1],
      [a, 3.5, 2, 2],
    ]);
  }));

test("a rating round with favorite requires a rating first, allows one favorite, and keeps average ranking", () =>
  rolledBack(async (tx) => {
    const { owner, light, register, submit, rounds, ballots, create, inviteJuror, ballotOf } = await setup(tx);
    const a = await submit((await register("Ada")).id, light.id);
    const b = await submit((await register("Bo")).id, light.id);
    const round = await create({ name: "Jury favorite", rules: starsWithFavorite, voters: "jury", open: true });
    const dee = await inviteJuror("Dee", [{ round_id: round.id }]);
    const ballot = await ballotOf(dee.caller);

    expect(await ballots.fails((x) => x.vote(dee.caller, ballot.id, a, { favorite: true }))).toBe("VoteInvalid");

    await ballots.run((x) => x.vote(dee.caller, ballot.id, a, { value: 4 }));
    await ballots.run((x) => x.vote(dee.caller, ballot.id, a, { favorite: true }));
    await ballots.run((x) => x.vote(dee.caller, ballot.id, b, { value: 5 }));

    const first = (await ballots.run((x) => x.get(dee.caller, ballot.id))).votes;
    expect(first.find((v) => v.entry_id === a)).toMatchObject({ value: 4, favorite: true });

    const results = (await rounds.run((r) => r.results(owner, round.id))).items;
    expect(results.map((result) => [result.submission_id, result.average, result.favorites, result.rank])).toEqual([
      [b, 5, 0, 1],
      [a, 4, 1, 2],
    ]);

    await ballots.run((x) => x.vote(dee.caller, ballot.id, b, { favorite: true }));
    const moved = (await ballots.run((x) => x.get(dee.caller, ballot.id))).votes;
    expect(moved.filter((v) => v.favorite).map((v) => v.entry_id)).toEqual([b]);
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
      name: "Topic jury",
      target: "photo",
      split_by: "topic",
      rules: shortlistRules,
      voters: "jury",
      open: true,
    });

    const seriesJury = await create({
      name: "Series jury",
      target: "series",
      split_by: "class",
      rules: shortlistRules,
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

    // Cannot vote on a Shadow submission through the Light ballot.
    expect(await ballots.fails((b) => b.vote(dee.caller, lightBallot.id, adaShadow, {}))).toBe("EntryNotFound");

    await ballots.run((b) => b.vote(dee.caller, lightBallot.id, adaLight, { favorite: true }));
    await ballots.run((b) => b.vote(dee.caller, shadowBallot.id, adaShadow, {}));
    await ballots.run((b) => b.vote(dee.caller, seriesBallot.id, ada.id, { favorite: true }));

    // Per-slice results on a split round only include that slice's entries and votes.
    const lightResults = (await rounds.run((r) => r.results(owner, topicJury.id, { topic_id: light.id }))).items;
    expect(lightResults.map((r) => [r.submission_id, r.votes, r.favorites, r.rank])).toEqual([
      [adaLight, 1, 1, 1],
      [boLight, 0, 0, 2],
    ]);

    const shadowResults = (await rounds.run((r) => r.results(owner, topicJury.id, { topic_id: shadow.id }))).items;
    expect(shadowResults.map((r) => [r.submission_id, r.votes, r.rank])).toEqual([[adaShadow, 1, 1]]);

    // Update assignments without rotating Dee's link: drop Shadow, keep Light and Series.
    const updated = await jurors.run((j) =>
      j.update(owner, dee.juror.id, {
        note: "Focus on lighting",
        assignments: [
          { round_id: topicJury.id, topic_id: light.id },
          { round_id: seriesJury.id, class_id: class8!.id },
        ],
      }),
    );

    expect(updated.note).toBe("Focus on lighting");
    expect(updated.ballots).toHaveLength(2);
    expect((await ballots.run((b) => b.list(dee.caller))).items).toHaveLength(2);
    expect(await ballots.fails((b) => b.get(dee.caller, shadowBallot.id))).toBe("BallotNotFound");

    // Re-adding Shadow restores access with the same link.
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

test("a removed or expired juror loses all ballots and their votes stop counting", () =>
  rolledBack(async (tx) => {
    const { owner, competitionId, light, register, submit, rounds, jurors, ballots, create, inviteJuror, ballotOf } =
      await setup(tx);

    const a = await submit((await register("Ada")).id, light.id);
    const round = await create({ name: "Jury", rules: stars, voters: "jury", open: true });
    const dee = await inviteJuror("Dee", [{ round_id: round.id }]);
    const ballot = await ballotOf(dee.caller);
    await ballots.run((x) => x.vote(dee.caller, ballot.id, a, { value: 4 }));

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

    // Expiring the juror hides their ballots until extended.
    await jurors.run((j) => j.update(owner, dee.juror.id, { expires_at: new Date(Date.now() - 1000) }));
    expect((await ballots.run((x) => x.list(dee.caller))).items).toEqual([]);
    await jurors.run((j) => j.update(owner, dee.juror.id, { expires_at: null }));
    expect((await ballots.run((x) => x.list(dee.caller))).items).toHaveLength(1);

    await jurors.run((j) => j.revoke(owner, dee.juror.id));

    expect((await ballots.run((x) => x.list(dee.caller))).items).toEqual([]);
    expect(await ballots.fails((x) => x.get(dee.caller, ballot.id))).toBe("BallotNotFound");
    expect((await rounds.run((r) => r.results(owner, round.id))).items[0]?.votes).toBe(0);
  }));

test("a closed round takes no votes, and a tiebreak round takes chosen entries from it", () =>
  rolledBack(async (tx) => {
    const { owner, light, register, submit, rounds, ballots, create, close, ballotOf } = await setup(tx);
    const ada = await register("Ada");
    const a = await submit(ada.id, light.id);
    const b = await submit((await register("Bo")).id, light.id);
    const c = await submit((await register("Cy")).id, light.id);
    const round = await create({ name: "Peer vote", rules: peerVote, voters: "participants", open: true });

    const ballot = await ballotOf(ada.caller);
    const tiebreak = { name: "Tiebreak", rules: peerVote, voters: "participants", source_round_id: round.id } as const;

    expect(
      await rounds.fails((r) =>
        r.create(owner, { competition_id: round.competition_id, ...tiebreak, entry_ids: [b, c] }),
      ),
    ).toBe("SourceRoundNotClosed");

    await close(round.id);

    expect(await ballots.fails((x) => x.vote(ada.caller, ballot.id, b, {}))).toBe("RoundNotOpen");

    const created = await create({ ...tiebreak, entry_ids: [b, c] });
    expect(created.entries).toBe(2);
    expect(
      await rounds.fails((r) =>
        r.create(owner, {
          competition_id: round.competition_id,
          ...tiebreak,
          entry_ids: [a, crypto.randomUUID()],
        }),
      ),
    ).toBe("RoundEntriesInvalid");
  }));

test("outsiders see no rounds or jurors and can't create, open or invite", () =>
  rolledBack(async (tx) => {
    const { competitionId, rounds, jurors, create } = await setup(tx);
    const round = await create({ name: "Jury", rules: stars, voters: "jury" });
    const stranger = await createUser(tx, "Stranger");

    expect((await rounds.run((r) => r.list(stranger, { competition_id: competitionId }))).items).toEqual([]);
    expect((await jurors.run((j) => j.list(stranger, { competition_id: competitionId }))).items).toEqual([]);
    expect(await rounds.fails((r) => r.get(stranger, round.id))).toBe("RoundNotFound");
    expect(await rounds.fails((r) => r.open(stranger, round.id, null))).toBe("RoundNotFound");
    expect(
      await rounds.fails((r) =>
        r.create(stranger, { competition_id: competitionId, name: "Mine", rules: stars, voters: "jury" }),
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

    const draft = await create({ name: "Draft jury", rules: shortlistRules, voters: "jury", split_by: "none" });

    const edited = await rounds.run((r) =>
      r.update(owner, draft.id, {
        name: "Topic stars",
        split_by: "topic",
        rules: stars,
      }),
    );

    expect(edited).toMatchObject({ name: "Topic stars", split_by: "topic", rules: stars });

    await rounds.run((r) => r.open(owner, draft.id, null));
    expect(await rounds.fails((r) => r.update(owner, draft.id, { rules: shortlistRules }))).toBe("RoundStarted");

    const renamed = await rounds.run((r) => r.update(owner, draft.id, { name: "Renamed live" }));
    expect(renamed.name).toBe("Renamed live");
  }));

test("a round can take the photos of one class or one division", () =>
  rolledBack(async (tx) => {
    const { owner, competitionId, light, register, submit, rounds, create } = await setup(tx);

    const [youth] = await tx
      .insert(model.classes)
      .values({ competitionId, name: "Youth", firstPosition: 1, topicCount: 2 })
      .returning();

    const [phone] = await tx.insert(model.divisions).values({ competitionId, name: "Phone" }).returning();
    const young = await submit((await register("Ada", { classId: youth!.id })).id, light.id);
    const onPhone = await submit((await register("Bo", { divisionId: phone!.id })).id, light.id);
    await submit((await register("Cy")).id, light.id);

    const byClass = await create({ name: "Youth jury", rules: stars, voters: "jury", class_id: youth!.id, open: true });

    const byDivision = await create({
      name: "Phone jury",
      rules: stars,
      voters: "jury",
      division_id: phone!.id,
      open: true,
    });

    expect(byClass).toMatchObject({ class_id: youth!.id, division_id: null, topic_id: null });

    const entriesOf = async (roundId: string) =>
      (await rounds.run((r) => r.results(owner, roundId))).items.map((result) => result.submission_id);

    expect(await entriesOf(byClass.id)).toEqual([young]);
    expect(await entriesOf(byDivision.id)).toEqual([onPhone]);

    const other = { competition_id: competitionId, name: "Other", rules: stars, voters: "jury" } as const;

    expect(await rounds.fails((r) => r.create(owner, { ...other, class_id: crypto.randomUUID() }))).toBe(
      "ClassNotFound",
    );
    expect(await rounds.fails((r) => r.create(owner, { ...other, division_id: crypto.randomUUID() }))).toBe(
      "DivisionNotFound",
    );
    expect(
      await rounds.fails((r) =>
        r.create(owner, { ...other, class_id: youth!.id, source_round_id: byClass.id, entry_ids: [young] }),
      ),
    ).toBe("RoundEntriesInvalid");
  }));

test("a juror's link works before the round opens, shows nothing to vote on, and opens only its own ballot", () =>
  rolledBack(async (tx) => {
    const { owner, light, register, submit, rounds, ballots, create, inviteJuror } = await setup(tx);
    const ada = await register("Ada");
    await submit(ada.id, light.id);
    await submit((await register("Bo")).id, light.id);
    const jury = await create({ name: "Jury", rules: stars, voters: "jury" });
    const dee = await inviteJuror("Dee", [{ round_id: jury.id }]);

    const [draft] = (await ballots.run((b) => b.list(dee.caller))).items;
    expect(draft).toMatchObject({ round_id: jury.id, opens_at: null });
    expect((await ballots.run((b) => b.get(dee.caller, draft!.id))).entries).toEqual([]);
    expect(await ballots.fails((b) => b.vote(dee.caller, draft!.id, crypto.randomUUID(), { value: 4 }))).toBe(
      "RoundNotOpen",
    );

    const peer = await create({ name: "Peer vote", rules: peerVote, voters: "participants", open: true });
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

test("closing, reopening and renaming a round; a submitted ballot takes no more changes", () =>
  rolledBack(async (tx) => {
    const { owner, light, register, submit, rounds, ballots, create, inviteJuror, ballotOf } = await setup(tx);
    const a = await submit((await register("Ada")).id, light.id);
    const b = await submit((await register("Bo")).id, light.id);
    const round = await create({ name: "Jury", rules: stars, voters: "jury" });

    expect(await rounds.fails((r) => r.update(owner, round.id, { closes_at: new Date(Date.now() + 60_000) }))).toBe(
      "RoundWindowInvalid",
    );
    expect(await rounds.fails((r) => r.open(owner, round.id, new Date(Date.now() - 1000)))).toBe("RoundWindowInvalid");

    const opened = await rounds.run((r) => r.open(owner, round.id, new Date(Date.now() + 60_000)));
    expect(opened.closes_at).not.toBeNull();

    const { caller } = await inviteJuror("Dee", [{ round_id: round.id }]);
    const ballot = await ballotOf(caller);
    await ballots.run((x) => x.vote(caller, ballot.id, a, { value: 2 }));

    await tx
      .update(model.rounds)
      .set({ opensAt: sql`now() - interval '1 hour'` })
      .where(eq(model.rounds.id, round.id));
    await rounds.run((r) => r.update(owner, round.id, { closes_at: new Date(Date.now() - 1000) }));
    expect(await ballots.fails((x) => x.vote(caller, ballot.id, b, { value: 5 }))).toBe("RoundNotOpen");
    expect(await ballots.fails((x) => x.unvote(caller, ballot.id, a))).toBe("RoundNotOpen");
    expect(await ballots.fails((x) => x.submit(caller, ballot.id))).toBe("RoundNotOpen");

    const reopened = await rounds.run((r) => r.update(owner, round.id, { name: "Final jury", closes_at: null }));
    expect(reopened).toMatchObject({ name: "Final jury", closes_at: null, voted: 1 });

    await ballots.run((x) => x.vote(caller, ballot.id, a, { value: 3 }));
    await ballots.run((x) => x.vote(caller, ballot.id, b, { value: 5 }));
    await ballots.run((x) => x.unvote(caller, ballot.id, b));
    expect((await ballots.run((x) => x.submit(caller, ballot.id))).submitted_at).not.toBeNull();
    expect(await ballots.fails((x) => x.vote(caller, ballot.id, b, { value: 5 }))).toBe("BallotSubmitted");
    expect(await ballots.fails((x) => x.unvote(caller, ballot.id, a))).toBe("BallotSubmitted");

    const results = (await rounds.run((r) => r.results(owner, round.id))).items;
    expect(results.map((result) => [result.submission_id, result.average, result.rank])).toEqual([
      [a, 3, 1],
      [b, null, 2],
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
      name: "Peer vote",
      rules: peerVote,
      voters: "participants",
      topic_id: light.id,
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
      results.map((result): readonly [string | null, number] => [result.submission_id, result.votes]).sort(byId),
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
    const round = await create({ name: "Jury", rules: stars, voters: "jury", open: true });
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
    const round = await create({ name: "Jury", rules: stars, voters: "jury", open: true });
    const dee = await inviteJuror("Dee", [{ round_id: round.id }]);
    const [ballot] = (await ballots.run((x) => x.list(dee.caller))).items;
    await ballots.run((x) => x.vote(dee.caller, ballot!.id, a, { value: 4 }));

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

    const peer = await create({ name: "Peer vote", rules: peerVote, voters: "participants" });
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

test("a series round judges each participant's photos together, scoped by class, and supports tiebreaks", () =>
  rolledBack(async (tx) => {
    const {
      owner,
      competitionId,
      light,
      shadow,
      register,
      submit,
      rounds,
      ballots,
      create,
      inviteJuror,
      close,
      ballotOf,
    } = await setup(tx);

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
          name: "Invalid series",
          target: "series",
          rules: shortlistRules,
          voters: "jury",
          topic_id: light.id,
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
      name: "8 hours series",
      target: "series",
      rules: shortlistRules,
      voters: "jury",
      class_id: class8!.id,
      open: true,
    });

    expect(seriesRound.target).toBe("series");
    expect(seriesRound.entries).toBe(2);

    const dee = await inviteJuror("Dee", [{ round_id: seriesRound.id }]);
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

    const results = (await rounds.run((r) => r.results(owner, seriesRound.id))).items;
    expect(
      results.map((r) => ({
        participant_id: r.participant_id,
        submission_id: r.submission_id,
        photo_count: r.photo_count,
        votes: r.votes,
        favorites: r.favorites,
        rank: r.rank,
      })),
    ).toEqual([
      { participant_id: ada.id, submission_id: null, photo_count: 2, votes: 1, favorites: 1, rank: 1 },
      { participant_id: bo.id, submission_id: null, photo_count: 1, votes: 1, favorites: 0, rank: 2 },
    ]);

    await close(seriesRound.id);

    const tiebreak = await create({
      name: "8 hours series tiebreak",
      rules: peerVote,
      voters: "jury",
      source_round_id: seriesRound.id,
      entry_ids: [adaEntry.id, boEntry.id],
    });

    expect(tiebreak.target).toBe("series");
    expect(tiebreak.entries).toBe(2);
  }));

test("createBatch inserts split topic and series rounds atomically", () =>
  rolledBack(async (tx) => {
    const { owner, competitionId, light, rounds } = await setup(tx);

    const batch = await rounds.run((r) =>
      r.createBatch(owner, {
        competition_id: competitionId,
        rounds: [
          { name: "Topic jury", target: "photo", split_by: "topic", rules: shortlistRules, voters: "jury" },
          { name: "Series jury", target: "series", split_by: "class", rules: shortlistRules, voters: "jury" },
        ],
      }),
    );

    expect(batch.items).toHaveLength(2);
    expect(batch.items.map((item) => [item.name, item.target, item.split_by])).toEqual([
      ["Topic jury", "photo", "topic"],
      ["Series jury", "series", "class"],
    ]);

    expect(
      await rounds.fails((r) =>
        r.createBatch(owner, {
          competition_id: competitionId,
          rounds: [{ name: "Bad", target: "series", rules: shortlistRules, voters: "jury", topic_id: light.id }],
        }),
      ),
    ).toBe("RoundEntriesInvalid");
  }));
