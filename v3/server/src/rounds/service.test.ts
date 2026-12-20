import { expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import * as Layer from "effect/Layer";
import { BallotsService } from "../ballots/service.ts";
import { ClassesService } from "../classes/service.ts";
import { CompetitionsService } from "../competitions/service.ts";
import type { User } from "../contract.ts";
import * as model from "../db/model.ts";
import { createOrganization, createUser, rolledBack, runner, type Tx } from "../db/testDb.ts";
import { DivisionsService } from "../divisions/service.ts";
import { JurorsService } from "../jurors/service.ts";
import { LiveService } from "../live/service.ts";
import { ParticipantsService } from "../participants/service.ts";
import { TopicsService } from "../topics/service.ts";
import { RoundsService } from "./service.ts";

const makeServices = (tx: Tx) => ({
  competitions: runner(tx, CompetitionsService, CompetitionsService.layer),
  topics: runner(tx, TopicsService, TopicsService.layer),
  classes: runner(tx, ClassesService, ClassesService.layer),
  divisions: runner(tx, DivisionsService, DivisionsService.layer),
  live: runner(tx, LiveService, LiveService.layer.pipe(Layer.provide(ParticipantsService.layer))),
  rounds: runner(tx, RoundsService, RoundsService.layer),
  jurors: runner(tx, JurorsService, JurorsService.layer),
  ballots: runner(tx, BallotsService, BallotsService.layer),
});

const jurorCaller = (token: string) => ({ user: null, guestTokens: [], jurorToken: token });
const guestCaller = (token: string) => ({ user: null, guestTokens: [token], jurorToken: null });

const setupEvent = async (tx: Tx, owner: User) => {
  const s = makeServices(tx);
  const organizationId = await createOrganization(tx, owner);

  const competition = await s.competitions.run((c) =>
    c.create(owner, {
      organization_id: organizationId,
      name: "Foto",
      time_zone: "Europe/Stockholm",
    }),
  );

  const topic1 = await s.topics.run((t) => t.create(owner, competition.id, "Shadows"));
  const topic2 = await s.topics.run((t) => t.create(owner, competition.id, "Motion"));

  const classFull = await s.classes.run((c) =>
    c.create(owner, { competition_id: competition.id, name: "Full day", first_position: 1, topic_count: 2 }),
  );

  const classHalf = await s.classes.run((c) =>
    c.create(owner, { competition_id: competition.id, name: "Half day", first_position: 1, topic_count: 1 }),
  );

  const divCamera = await s.divisions.run((d) =>
    d.create(owner, { competition_id: competition.id, name: "Camera", icon: "camera" }),
  );

  const divMobile = await s.divisions.run((d) =>
    d.create(owner, { competition_id: competition.id, name: "Mobile", icon: "smartphone" }),
  );

  const now = Date.now();

  await s.competitions.run((c) =>
    c.update(owner, competition.id, {
      opens_at: new Date(now - 60_000),
      closes_at: new Date(now + 3_600_000),
    }),
  );

  await s.competitions.run((c) => c.publish(owner, competition.id));

  const registerAndSubmit = async (
    firstName: string,
    lastName: string,
    email: string,
    classId: string,
    divisionId: string,
    topicIds: ReadonlyArray<string>,
  ) => {
    const reg = await s.live.run((l) =>
      l.register(null, competition.id, {
        first_name: firstName,
        last_name: lastName,
        email,
        class_id: classId,
        division_id: divisionId,
      }),
    );

    const token = reg.guest_token!;
    const subIds: Array<string> = [];

    for (const topicId of topicIds) {
      const sub = await s.live.run((l) => l.submit(guestCaller(token), reg.participant.id, topicId));
      subIds.push(sub.id);
    }

    return { participant: reg.participant, guestToken: token, submissionIds: subIds };
  };

  const mats = await registerAndSubmit("Mats", "Berg", "mats@test.se", classFull.id, divCamera.id, [
    topic1.id,
    topic2.id,
  ]);

  const mora = await registerAndSubmit("Mora", "Lind", "mora@test.se", classFull.id, divCamera.id, [
    topic1.id,
    topic2.id,
  ]);

  const lina = await registerAndSubmit("Lina", "Holm", "lina@test.se", classFull.id, divMobile.id, [
    topic1.id,
    topic2.id,
  ]);

  const oskar = await registerAndSubmit("Oskar", "Ek", "oskar@test.se", classHalf.id, divMobile.id, [topic1.id]);

  return {
    s,
    competition,
    topic1,
    topic2,
    classFull,
    classHalf,
    divCamera,
    divMobile,
    mats,
    mora,
    lina,
    oskar,
  };
};

test("two jurors judge the same topic round independently with private stars, ranked notes, and transparent results", () =>
  rolledBack(async (tx) => {
    const owner = await createUser(tx, "Owner");
    const { s, competition, topic1 } = await setupEvent(tx, owner);

    const adam = await s.jurors.run((j) =>
      j.invite(owner, { competition_id: competition.id, name: "Adam", email: "adam@jury.se" }),
    );

    // Link-only juror without email is also supported.
    const sam = await s.jurors.run((j) => j.invite(owner, { competition_id: competition.id, name: "Sam" }));
    expect(sam.juror.email).toBeNull();

    const round = await s.rounds.run((r) =>
      r.create(owner, {
        competition_id: competition.id,
        name: "1. Shadows",
        voters: "jury",
        scope: "topic",
        topic_id: topic1.id,
        shortlist_size: 2,
        ranking: "ranked",
        juror_ids: [adam.juror.id, sam.juror.id],
      }),
    );

    expect(round.status).toBe("draft");
    expect(round.entries).toBe(4);
    expect(round.eligible_voters).toBe(2);
    expect(round.jurors).toHaveLength(2);

    // Juror sees draft round in list, but gets 0 entries before it opens.
    const draftDetail = await s.ballots.run((b) => b.get(jurorCaller(adam.token), round.id));
    expect(draftDetail.ballot.status).toBe("draft");
    expect(draftDetail.entries).toHaveLength(0);

    const opened = await s.rounds.run((r) => r.open(owner, round.id, null));
    expect(opened.status).toBe("open");
    expect(opened.entries).toBe(4);

    // Adam rates stars privately, picks 2, reorders, adds a note, and submits.
    const adamDetail = await s.ballots.run((b) => b.get(jurorCaller(adam.token), round.id));
    expect(adamDetail.entries).toHaveLength(4);
    const [e1, e2, e3] = adamDetail.entries;

    await s.ballots.run((b) => b.setStar(jurorCaller(adam.token), round.id, e1!.id, 5));
    await s.ballots.run((b) => b.setStar(jurorCaller(adam.token), round.id, e2!.id, 4));
    await s.ballots.run((b) => b.vote(jurorCaller(adam.token), round.id, e1!.id, { note: "Crisp light" }));
    await s.ballots.run((b) => b.vote(jurorCaller(adam.token), round.id, e2!.id, {}));

    // Reorder so e2 is #1 and e1 is #2.
    const reordered = await s.ballots.run((b) => b.reorder(jurorCaller(adam.token), round.id, [e2!.id, e1!.id]));
    expect(reordered.items.map((v) => [v.entry_id, v.rank])).toEqual([
      [e2!.id, 1],
      [e1!.id, 2],
    ]);

    // 3rd pick hits VoteLimitReached.
    expect(await s.ballots.fails((b) => b.vote(jurorCaller(adam.token), round.id, e3!.id, {}))).toBe(
      "VoteLimitReached",
    );

    const adamSubmitted = await s.ballots.run((b) => b.submit(jurorCaller(adam.token), round.id));
    expect(adamSubmitted.submitted_at).not.toBeNull();

    // Sam does not see Adam's stars or picks, and submits independently.
    const samDetail = await s.ballots.run((b) => b.get(jurorCaller(sam.token), round.id));
    expect(samDetail.votes).toHaveLength(0);
    expect(samDetail.stars).toHaveLength(0);

    await s.ballots.run((b) => b.vote(jurorCaller(sam.token), round.id, e2!.id, { note: "My favorite too" }));
    await s.ballots.run((b) => b.vote(jurorCaller(sam.token), round.id, e3!.id, {}));
    await s.ballots.run((b) => b.submit(jurorCaller(sam.token), round.id));

    const results = await s.rounds.run((r) => r.results(owner, round.id));
    expect(results.items[0]!.entry_id).toBe(e2!.id);
    expect(results.items[0]!.top_picks).toBe(2);
    expect(results.items[0]!.picks).toBe(2);
    expect(results.items[0]!.juror_votes).toHaveLength(2);
    expect(results.items[0]!.participant_reference).toBeGreaterThanOrEqual(1);

    // Juror detail votes endpoint returns Adam's picks and never stars.
    const adamVotes = await s.jurors.run((j) => j.votes(owner, adam.juror.id));
    expect(adamVotes.items).toHaveLength(2);
    expect(adamVotes.items[0]!.round_name).toBe("1. Shadows");
  }));

test("participant peer voting is lazy, hides own photos, and sits out finalists in a 2-photo tiebreaker", () =>
  rolledBack(async (tx) => {
    const owner = await createUser(tx, "Owner");
    const { s, competition, mats, mora, lina, oskar } = await setupEvent(tx, owner);

    const peerRound = await s.rounds.run((r) =>
      r.create(owner, {
        competition_id: competition.id,
        name: "Participant vote",
        voters: "participants",
        scope: "all",
        shortlist_size: 1,
        open: true,
      }),
    );

    expect(peerRound.status).toBe("open");
    expect(peerRound.entries).toBe(7); // mats(2) + mora(2) + lina(2) + oskar(1)
    expect(peerRound.eligible_voters).toBe(4);

    // Mats sees all photos except his own 2 photos.
    const matsDetail = await s.ballots.run((b) => b.get(guestCaller(mats.guestToken), peerRound.id));
    expect(matsDetail.entries).toHaveLength(5);
    expect(matsDetail.ballot.ineligible_reason).toBeNull();

    // Participants cannot use jury stars.
    expect(
      await s.ballots.fails((b) => b.setStar(guestCaller(mats.guestToken), peerRound.id, matsDetail.entries[0]!.id, 5)),
    ).toBe("VoteInvalid");

    // Mats votes for Mora's first photo, Lina votes for Mats's first photo -> 1-1 tie!
    const allResultsBefore = await s.rounds.run((r) => r.results(owner, peerRound.id));
    const matsEntry = allResultsBefore.items.find((item) => item.submission_id === mats.submissionIds[0])!;
    const moraEntry = allResultsBefore.items.find((item) => item.submission_id === mora.submissionIds[0])!;

    // Mats cannot vote for his own photo.
    expect(
      await s.ballots.fails((b) => b.vote(guestCaller(mats.guestToken), peerRound.id, matsEntry.entry_id, {})),
    ).toBe("EntryNotFound");

    await s.ballots.run((b) => b.vote(guestCaller(mats.guestToken), peerRound.id, moraEntry.entry_id, {}));
    await s.ballots.run((b) => b.submit(guestCaller(mats.guestToken), peerRound.id));

    await s.ballots.run((b) => b.vote(guestCaller(lina.guestToken), peerRound.id, matsEntry.entry_id, {}));
    await s.ballots.run((b) => b.submit(guestCaller(lina.guestToken), peerRound.id));

    const peerVoters = await s.rounds.run((r) => r.voters(owner, peerRound.id));
    expect(peerVoters.items).toHaveLength(4);
    expect(
      peerVoters.items
        .filter((v) => v.voted_at === null)
        .map((v) => v.participant_id)
        .sort(),
    ).toEqual([mora.participant.id, oskar.participant.id].sort());
    expect(
      peerVoters.items
        .filter((v) => v.voted_at !== null)
        .map((v) => v.participant_id)
        .sort(),
    ).toEqual([mats.participant.id, lina.participant.id].sort());
    expect(peerVoters.items[0]!.voted_at).toBeNull();
    expect(peerVoters.items[1]!.voted_at).toBeNull();

    const pagedVoters = await s.rounds.run((r) => r.voters(owner, peerRound.id, { page: 2, limit: 2 }));
    expect(pagedVoters.items).toHaveLength(2);
    expect(pagedVoters.pagination.total_count).toBe(4);
    expect(pagedVoters.pagination.max_page).toBe(2);
    expect(pagedVoters.items.every((v) => v.voted_at !== null)).toBe(true);

    const byName = await s.rounds.run((r) => r.voters(owner, peerRound.id, { query: "lina" }));
    expect(byName.items.map((v) => v.participant_id)).toEqual([lina.participant.id]);

    const byRef = await s.rounds.run((r) =>
      r.voters(owner, peerRound.id, { query: `#${oskar.participant.reference}` }),
    );

    expect(byRef.items.map((v) => v.participant_id)).toEqual([oskar.participant.id]);

    const closedPeer = await s.rounds.run((r) => r.close(owner, peerRound.id));
    expect(closedPeer.status).toBe("closed");
    expect(closedPeer.voted).toBe(2);

    // Start a 2-photo tiebreaker limited to Mats's and Mora's tied submissions.
    const tiebreaker = await s.rounds.run((r) =>
      r.create(owner, {
        competition_id: competition.id,
        name: "Tiebreaker",
        voters: "participants",
        scope: "custom",
        source_round_id: peerRound.id,
        submission_ids: [mats.submissionIds[0]!, mora.submissionIds[0]!],
        shortlist_size: 1,
        open: true,
      }),
    );

    expect(tiebreaker.entries).toBe(2);

    // Mats and Mora are finalists in a 2-entry round -> sit out with ineligible_reason: "finalist".
    const matsTieDetail = await s.ballots.run((b) => b.get(guestCaller(mats.guestToken), tiebreaker.id));
    expect(matsTieDetail.ballot.ineligible_reason).toBe("finalist");
    expect(matsTieDetail.entries).toHaveLength(0);
    expect(await s.ballots.fails((b) => b.submit(guestCaller(mats.guestToken), tiebreaker.id))).toBe(
      "BallotIneligible",
    );

    // Lina and Oskar are NOT finalists -> both see both entries and can vote!
    const linaTieDetail = await s.ballots.run((b) => b.get(guestCaller(lina.guestToken), tiebreaker.id));
    expect(linaTieDetail.ballot.ineligible_reason).toBeNull();
    expect(linaTieDetail.entries).toHaveLength(2);

    await s.ballots.run((b) => b.vote(guestCaller(lina.guestToken), tiebreaker.id, linaTieDetail.entries[0]!.id, {}));
    await s.ballots.run((b) => b.submit(guestCaller(lina.guestToken), tiebreaker.id));

    const oskarTieDetail = await s.ballots.run((b) => b.get(guestCaller(oskar.guestToken), tiebreaker.id));
    expect(oskarTieDetail.entries).toHaveLength(2);
    await s.ballots.run((b) => b.vote(guestCaller(oskar.guestToken), tiebreaker.id, oskarTieDetail.entries[0]!.id, {}));
    await s.ballots.run((b) => b.submit(guestCaller(oskar.guestToken), tiebreaker.id));

    const tieResults = await s.rounds.run((r) => r.results(owner, tiebreaker.id));
    expect(tieResults.items[0]!.picks).toBe(2);
  }));

test("class rounds always judge full series and support favorite mode and custom series follow-ups", () =>
  rolledBack(async (tx) => {
    const owner = await createUser(tx, "Owner");
    const { s, competition, classFull, mats, mora } = await setupEvent(tx, owner);

    const juror = await s.jurors.run((j) =>
      j.invite(owner, { competition_id: competition.id, name: "Ingrid", email: "ingrid@jury.se" }),
    );

    const seriesRound = await s.rounds.run((r) =>
      r.create(owner, {
        competition_id: competition.id,
        name: "Full day series",
        voters: "jury",
        scope: "class",
        class_id: classFull.id,
        shortlist_size: 2,
        ranking: "favorite",
        juror_ids: [juror.juror.id],
        open: true,
      }),
    );

    expect(seriesRound.target).toBe("series");
    expect(seriesRound.entries).toBe(3); // mats, mora, lina are in Full day

    const detail = await s.ballots.run((b) => b.get(jurorCaller(juror.token), seriesRound.id));
    expect(detail.entries).toHaveLength(3);
    expect(detail.entries[0]!.photos).toHaveLength(2);

    const [first, second] = detail.entries;
    await s.ballots.run((b) => b.vote(jurorCaller(juror.token), seriesRound.id, first!.id, {}));
    await s.ballots.run((b) => b.vote(jurorCaller(juror.token), seriesRound.id, second!.id, {}));

    // Favorite mode requires marking a favorite before submitting.
    expect(await s.ballots.fails((b) => b.submit(jurorCaller(juror.token), seriesRound.id))).toBe("BallotIncomplete");

    await s.ballots.run((b) => b.vote(jurorCaller(juror.token), seriesRound.id, second!.id, { favorite: true }));
    await s.ballots.run((b) => b.submit(jurorCaller(juror.token), seriesRound.id));

    // Create custom series follow-up with Mats & Mora.
    const followUp = await s.rounds.run((r) =>
      r.create(owner, {
        competition_id: competition.id,
        name: "Series finals",
        voters: "jury",
        scope: "custom",
        target: "series",
        participant_ids: [mats.participant.id, mora.participant.id],
        shortlist_size: 1,
        juror_ids: [juror.juror.id],
        open: true,
      }),
    );

    expect(followUp.target).toBe("series");
    expect(followUp.entries).toBe(2);
  }));

test("lifecycle: batch create, unlock ballot, reopen, sync late submissions, remove entry, and soft-delete cleanup", () =>
  rolledBack(async (tx) => {
    const owner = await createUser(tx, "Owner");
    const { s, competition, topic1, topic2, classFull, divCamera, mats } = await setupEvent(tx, owner);

    const batch = await s.rounds.run((r) =>
      r.createBatch(owner, {
        competition_id: competition.id,
        rounds: [
          {
            name: "1. Shadows",
            voters: "jury",
            scope: "topic",
            topic_id: topic1.id,
            shortlist_size: 3,
            ranking: "ranked",
          },
          {
            name: "2. Motion",
            voters: "jury",
            scope: "topic",
            topic_id: topic2.id,
            shortlist_size: 3,
            ranking: "ranked",
          },
        ],
      }),
    );

    expect(batch.items).toHaveLength(2);
    const round = batch.items[0]!;

    // Invite juror directly assigned to both batch rounds.
    const judge = await s.jurors.run((j) =>
      j.invite(owner, {
        competition_id: competition.id,
        name: "Klara",
        email: "klara@jury.se",
        round_ids: batch.items.map((item) => item.id),
      }),
    );

    expect(judge.juror.rounds).toHaveLength(2);

    await s.rounds.run((r) => r.open(owner, round.id, null));

    const detail = await s.ballots.run((b) => b.get(jurorCaller(judge.token), round.id));
    const [e1, e2, e3] = detail.entries;
    await s.ballots.run((b) => b.vote(jurorCaller(judge.token), round.id, e1!.id, {}));
    await s.ballots.run((b) => b.vote(jurorCaller(judge.token), round.id, e2!.id, {}));
    await s.ballots.run((b) => b.vote(jurorCaller(judge.token), round.id, e3!.id, {}));
    await s.ballots.run((b) => b.submit(jurorCaller(judge.token), round.id));

    // Close and reopen round.
    const closed = await s.rounds.run((r) => r.close(owner, round.id));
    expect(closed.status).toBe("closed");

    const reopened = await s.rounds.run((r) => r.reopen(owner, round.id, null));
    expect(reopened.status).toBe("open");

    // Unlock Klara's submitted ballot so she can change picks.
    await s.rounds.run((r) => r.unlockJurorBallot(owner, round.id, judge.juror.id));
    const unlockedDetail = await s.ballots.run((b) => b.get(jurorCaller(judge.token), round.id));
    expect(unlockedDetail.ballot.submitted_at).toBeNull();
    expect(unlockedDetail.votes).toHaveLength(3);

    // Late participant registers and uploads -> syncEntries appends without renumbering existing entries.
    const late = await s.live.run((l) =>
      l.register(null, competition.id, {
        first_name: "Late",
        last_name: "Joiner",
        email: "late@test.se",
        class_id: classFull.id,
        division_id: divCamera.id,
      }),
    );

    await s.live.run((l) => l.submit(guestCaller(late.guest_token!), late.participant.id, topic1.id));

    const synced = await s.rounds.run((r) => r.syncEntries(owner, round.id));
    expect(synced.entries).toBe(5);

    // Remove e1 (rank 1) -> ranks compact to 1, 2 for e2, e3.
    await s.rounds.run((r) => r.removeEntry(owner, round.id, e1!.id));
    const afterRemove = await s.ballots.run((b) => b.get(jurorCaller(judge.token), round.id));
    expect(afterRemove.entries).toHaveLength(4);
    expect(afterRemove.votes.map((v) => [v.entry_id, v.rank])).toEqual([
      [e2!.id, 1],
      [e3!.id, 2],
    ]);

    // Soft-deleting a voted participant prunes orphaned votes and lets juror submit cleanly.
    await tx
      .update(model.participants)
      .set({ deletedAt: sql`now()` })
      .where(eq(model.participants.id, mats.participant.id));
    const remaining = await s.ballots.run((b) => b.get(jurorCaller(judge.token), round.id));
    const needed = Math.min(3, remaining.entries.length) - remaining.votes.length;
    const unpicked = remaining.entries.filter((e) => !remaining.votes.some((v) => v.entry_id === e.id));

    for (const candidate of unpicked.slice(0, Math.max(0, needed))) {
      await s.ballots.run((b) => b.vote(jurorCaller(judge.token), round.id, candidate.id, {}));
    }

    const submitted = await s.ballots.run((b) => b.submit(jurorCaller(judge.token), round.id));
    expect(submitted.submitted_at).not.toBeNull();
  }));

test("throttles juror last_seen_at writes within a minute and validates batch references", () =>
  rolledBack(async (tx) => {
    const owner = await createUser(tx, "Owner");
    const { s, competition, topic1 } = await setupEvent(tx, owner);

    const juror = await s.jurors.run((j) =>
      j.invite(owner, { competition_id: competition.id, name: "Nils", email: "nils@jury.se" }),
    );

    const round = await s.rounds.run((r) =>
      r.create(owner, {
        competition_id: competition.id,
        name: "Shadows",
        voters: "jury",
        scope: "topic",
        topic_id: topic1.id,
        shortlist_size: 1,
        juror_ids: [juror.juror.id],
        open: true,
      }),
    );

    // First juror request sets last_seen_at.
    await s.ballots.run((b) => b.get(jurorCaller(juror.token), round.id));

    const [afterFirst] = await tx
      .select({ lastSeenAt: model.jurors.lastSeenAt })
      .from(model.jurors)
      .where(eq(model.jurors.id, juror.juror.id));

    expect(afterFirst?.lastSeenAt).not.toBeNull();

    // Move last_seen_at 30 seconds back (still within 1-minute window) -> next request skips the write.
    const recentTime = new Date(Date.now() - 30_000);

    await tx.update(model.jurors).set({ lastSeenAt: recentTime }).where(eq(model.jurors.id, juror.juror.id));

    await s.ballots.run((b) => b.list(jurorCaller(juror.token)));

    const [afterThrottled] = await tx
      .select({ lastSeenAt: model.jurors.lastSeenAt })
      .from(model.jurors)
      .where(eq(model.jurors.id, juror.juror.id));

    expect(afterThrottled?.lastSeenAt?.getTime()).toBe(recentTime.getTime());

    // Move last_seen_at 2 minutes back -> next request refreshes it.
    const staleTime = new Date(Date.now() - 120_000);

    await tx.update(model.jurors).set({ lastSeenAt: staleTime }).where(eq(model.jurors.id, juror.juror.id));

    await s.ballots.run((b) => b.get(jurorCaller(juror.token), round.id));

    const [afterStale] = await tx
      .select({ lastSeenAt: model.jurors.lastSeenAt })
      .from(model.jurors)
      .where(eq(model.jurors.id, juror.juror.id));

    expect(afterStale?.lastSeenAt?.getTime()).toBeGreaterThan(staleTime.getTime());

    // Batch create rejects nonexistent topic, class, division, and juror IDs.
    const missingId = crypto.randomUUID();

    expect(
      await s.rounds.fails((r) =>
        r.createBatch(owner, {
          competition_id: competition.id,
          rounds: [{ name: "Bad topic", voters: "jury", scope: "topic", topic_id: missingId, shortlist_size: 1 }],
        }),
      ),
    ).toBe("TopicNotFound");

    expect(
      await s.rounds.fails((r) =>
        r.createBatch(owner, {
          competition_id: competition.id,
          rounds: [{ name: "Bad class", voters: "jury", scope: "class", class_id: missingId, shortlist_size: 1 }],
        }),
      ),
    ).toBe("ClassNotFound");

    expect(
      await s.rounds.fails((r) =>
        r.createBatch(owner, {
          competition_id: competition.id,
          rounds: [{ name: "Bad division", voters: "jury", scope: "all", division_id: missingId, shortlist_size: 1 }],
        }),
      ),
    ).toBe("DivisionNotFound");

    expect(
      await s.rounds.fails((r) =>
        r.createBatch(owner, {
          competition_id: competition.id,
          rounds: [
            {
              name: "Bad juror",
              voters: "jury",
              scope: "topic",
              topic_id: topic1.id,
              shortlist_size: 1,
              juror_ids: [missingId],
            },
          ],
        }),
      ),
    ).toBe("RoundConfigInvalid");
  }));
