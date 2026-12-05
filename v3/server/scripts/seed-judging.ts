import { randomBytes } from "node:crypto";
import { eq, inArray, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import * as Effect from "effect/Effect";
import { Pool } from "pg";
import { JUROR_TOKEN_PREFIX } from "../src/auth/BallotSession.ts";
import { hashToken } from "../src/auth/tokens.ts";
import { Db } from "../src/db/Db.ts";
import * as model from "../src/db/model.ts";
import { splitName } from "../src/participants/name.ts";
import { ProgressService } from "../src/participants/ProgressService.ts";

const LOCAL_DATABASE_URL = "postgres://postgres:postgres@localhost:5433/blikka";
const WEBSITE_URL = "http://localhost:5173";
const ORGANIZATION_ID = "5eed0000-0000-7000-8000-000000000001";
const COMPETITION_ID = "5eed0000-0000-7000-8000-000000000200";
const COMPETITION_SLUG = "hostsalong-2026";
const COMPETITION_NAME = "Höstsalong 2026";

const ownerEmail = (process.argv[2] ?? "you@example.com").toLowerCase();

let state = 20261202;

const random = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const shuffled = <T>(items: ReadonlyArray<T>) =>
  items
    .map((item) => ({ item, key: random() }))
    .sort((a, b) => a.key - b.key)
    .map(({ item }) => item);

const deterministicToken = async (label: string) => `${JUROR_TOKEN_PREFIX}${await hashToken(`seed-judging:${label}`)}`;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const now = new Date();
const thisHour = Math.floor(now.getTime() / HOUR) * HOUR;

const TOPICS = ["Morgonljus", "Spegling", "I rörelse", "Skuggor"] as const;

const CLASSES = [
  { name: "Heldag", description: "Alla fyra ämnen under dagen.", first: 1, count: 4 },
  { name: "Halvdag", description: "De två första ämnena.", first: 1, count: 2 },
] as const;

const DIVISIONS = ["Kamera", "Mobil"] as const;

const PARTICIPANTS = [
  { name: "Anna Lindqvist", email: "anna.lindqvist@example.com", className: "Heldag", divisionName: "Kamera" },
  { name: "Erik Sjöberg", email: "erik.sjoberg@example.com", className: "Heldag", divisionName: "Kamera" },
  { name: "Maja Engström", email: "maja.engstrom@example.org", className: "Heldag", divisionName: "Kamera" },
  { name: "Oskar Berg", email: "oskar.berg@example.com", className: "Heldag", divisionName: "Mobil" },
  { name: "Linnea Holm", email: "linnea.holm@example.net", className: "Heldag", divisionName: "Kamera" },
  { name: "Filip Wallin", email: "filip.wallin@example.com", className: "Halvdag", divisionName: "Kamera" },
  { name: "Frida Nyström", email: "frida.nystrom@example.org", className: "Heldag", divisionName: "Mobil" },
  { name: "Hugo Björk", email: "hugo.bjork@example.com", className: "Heldag", divisionName: "Kamera" },
  { name: "Tove Ek", email: "tove.ek@example.net", className: "Halvdag", divisionName: "Mobil" },
  { name: "Amir Hassan", email: "amir.hassan@example.com", className: "Heldag", divisionName: "Kamera" },
  { name: "Aino Korhonen", email: "aino.korhonen@example.org", className: "Heldag", divisionName: "Mobil" },
  { name: "Mateo García", email: "mateo.garcia@example.com", className: "Heldag", divisionName: "Kamera" },
  { name: "Astrid Falk", email: "astrid.falk@example.net", className: "Halvdag", divisionName: "Kamera" },
  { name: "Kenji Tanaka", email: "kenji.tanaka@example.com", className: "Heldag", divisionName: "Mobil" },
  { name: "Noor Ahmed", email: "noor.ahmed@example.org", className: "Heldag", divisionName: "Kamera" },
  { name: "Greta Åström", email: "greta.astrom@example.com", className: "Halvdag", divisionName: "Mobil" },
  { name: "Tomas Novak", email: "tomas.novak@example.net", className: "Heldag", divisionName: "Kamera" },
  { name: "Vera Blom", email: "vera.blom@example.com", className: "Heldag", divisionName: "Mobil" },
] as const;

const NOTES = [
  "Fint ljus och stark känsla av djup.",
  "Ren komposition, blicken landar direkt rätt.",
  "Oväntad tolkning av ämnet som verkligen sitter.",
  "Starkast i omgången hittills.",
  "Hade vunnit på en något tajtare beskärning.",
  "Snygg kontrast i skuggpartierna.",
] as const;

type JurorSpec = {
  key: string;
  name: string;
  email: string;
  progress: number;
  revoked?: boolean;
};

type RoundSpec = {
  key: string;
  name: string;
  voters: "jury" | "participants";
  rules:
    | { method: "rating"; scale: 5 | 10; favorite?: boolean }
    | { method: "pick"; maxVotes: number; favorite: boolean };
  topic?: number;
  division?: (typeof DIVISIONS)[number];
  source?: { round: string; top: number };
  state: "draft" | "open" | "closed";
  closesInDays?: number;
  jurors?: ReadonlyArray<JurorSpec>;
  turnout?: number;
  tie?: boolean;
  ownerVoted?: boolean;
};

const ROUNDS: ReadonlyArray<RoundSpec> = [
  {
    key: "shortlist-camera",
    name: "Förhandsurval – Kamera",
    voters: "jury",
    rules: { method: "pick", maxVotes: 10, favorite: true },
    division: "Kamera",
    state: "closed",
    jurors: [
      { key: "shortlist-ingrid", name: "Ingrid Wahl", email: "ingrid.wahl@example.org", progress: 1 },
      { key: "shortlist-samir", name: "Samir Aziz", email: "samir.aziz@example.org", progress: 1 },
      { key: "shortlist-petra", name: "Petra Lund", email: "petra.lund@example.org", progress: 1 },
      { key: "shortlist-jonas", name: "Jonas Ek", email: "jonas.ek@example.org", progress: 0.4, revoked: true },
    ],
  },
  {
    key: "final-rating-10",
    name: "Final – Juryns betyg",
    voters: "jury",
    rules: { method: "rating", scale: 10 },
    source: { round: "shortlist-camera", top: 12 },
    state: "open",
    closesInDays: 3,
    jurors: [
      { key: "final-ingrid", name: "Ingrid Wahl", email: "ingrid.wahl@example.org", progress: 1 },
      { key: "final-samir", name: "Samir Aziz", email: "samir.aziz@example.org", progress: 0.45 },
      { key: "final-petra", name: "Petra Lund", email: "petra.lund@example.org", progress: 0 },
    ],
  },
  {
    key: "jury-pick-topic1",
    name: "Juryns urval – Morgonljus",
    voters: "jury",
    rules: { method: "pick", maxVotes: 6, favorite: true },
    topic: 1,
    state: "open",
    jurors: [
      { key: "pick-ingrid", name: "Ingrid Wahl", email: "ingrid.wahl@example.org", progress: 1 },
      { key: "pick-samir", name: "Samir Aziz", email: "samir.aziz@example.org", progress: 0.5 },
      { key: "pick-petra", name: "Petra Lund", email: "petra.lund@example.org", progress: 0 },
    ],
  },
  {
    key: "mobile-rating-5",
    name: "Mobilklassen – 5 stjärnor",
    voters: "jury",
    rules: { method: "rating", scale: 5 },
    division: "Mobil",
    state: "open",
    closesInDays: 5,
    jurors: [
      { key: "mobile-samir", name: "Samir Aziz", email: "samir.aziz@example.org", progress: 0.5 },
      { key: "mobile-petra", name: "Petra Lund", email: "petra.lund@example.org", progress: 0 },
    ],
  },
  {
    key: "public-tie-closed",
    name: "Publikens val – Spegling",
    voters: "participants",
    rules: { method: "pick", maxVotes: 1, favorite: false },
    topic: 2,
    state: "closed",
    tie: true,
    ownerVoted: true,
  },
  {
    key: "public-multi-open",
    name: "Publikens val – Morgonljus",
    voters: "participants",
    rules: { method: "pick", maxVotes: 3, favorite: false },
    topic: 1,
    state: "open",
    closesInDays: 2,
    turnout: 0.6,
    ownerVoted: false,
  },
  {
    key: "public-single-open",
    name: "Bästa rörelsebild",
    voters: "participants",
    rules: { method: "pick", maxVotes: 1, favorite: false },
    topic: 3,
    state: "open",
    closesInDays: 2,
    turnout: 0.5,
    ownerVoted: false,
  },
  {
    key: "jury-single-pick",
    name: "Snabbval – En bild (By Camera-läge)",
    voters: "jury",
    rules: { method: "pick", maxVotes: 1, favorite: false },
    topic: 3,
    state: "open",
    closesInDays: 2,
    jurors: [{ key: "single-petra", name: "Petra Lund", email: "petra.lund@example.org", progress: 0 }],
  },
  {
    key: "draft-topic4",
    name: "Skuggor – Utkast",
    voters: "jury",
    rules: { method: "rating", scale: 5 },
    topic: 4,
    state: "draft",
    jurors: [{ key: "draft-ingrid", name: "Ingrid Wahl", email: "ingrid.wahl@example.org", progress: 0 }],
  },
];

const pool = new Pool({ connectionString: LOCAL_DATABASE_URL, max: 1 });
const db = drizzle({ client: pool });

const output = await db.transaction(async (tx) => {
  const [owner] = await tx
    .insert(model.user)
    .values({ name: ownerEmail.split("@")[0] ?? "Organizer", email: ownerEmail, emailVerified: true })
    .onConflictDoUpdate({ target: model.user.email, set: { emailVerified: true } })
    .returning();

  const existingOrg = await tx
    .select({ id: model.organizations.id })
    .from(model.organizations)
    .where(eq(model.organizations.id, ORGANIZATION_ID));

  if (existingOrg.length === 0) {
    await tx
      .insert(model.organizations)
      .values({ id: ORGANIZATION_ID, name: "Södermalms Fotoklubb", createdAt: now, updatedAt: now });
    await tx
      .insert(model.organizationMembers)
      .values({ organizationId: ORGANIZATION_ID, userId: owner!.id, role: "owner", createdAt: now });
  }

  const existingCompetitions = await tx
    .select({ id: model.competitions.id })
    .from(model.competitions)
    .where(or(eq(model.competitions.id, COMPETITION_ID), eq(model.competitions.slug, COMPETITION_SLUG)));

  const staleIds = existingCompetitions.map((row) => row.id);

  if (staleIds.length > 0) {
    const roundIds = tx
      .select({ id: model.judgingRounds.id })
      .from(model.judgingRounds)
      .where(inArray(model.judgingRounds.competitionId, staleIds));

    const voterIds = tx
      .select({ id: model.judgingVoters.id })
      .from(model.judgingVoters)
      .where(inArray(model.judgingVoters.roundId, roundIds));

    const participantIds = tx
      .select({ id: model.participants.id })
      .from(model.participants)
      .where(inArray(model.participants.competitionId, staleIds));

    await tx.delete(model.judgingVotes).where(inArray(model.judgingVotes.voterId, voterIds));
    await tx.delete(model.judgingVoters).where(inArray(model.judgingVoters.roundId, roundIds));
    await tx.delete(model.judgingEntries).where(inArray(model.judgingEntries.roundId, roundIds));
    await tx.delete(model.judgingRounds).where(inArray(model.judgingRounds.competitionId, staleIds));
    await tx.delete(model.submissions).where(inArray(model.submissions.participantId, participantIds));
    await tx.delete(model.participants).where(inArray(model.participants.competitionId, staleIds));
    await tx.delete(model.classes).where(inArray(model.classes.competitionId, staleIds));
    await tx.delete(model.divisions).where(inArray(model.divisions.competitionId, staleIds));
    await tx.delete(model.topics).where(inArray(model.topics.competitionId, staleIds));
    await tx.delete(model.competitions).where(inArray(model.competitions.id, staleIds));
  }

  const createdAt = new Date(thisHour - 14 * DAY);
  const publishedAt = new Date(thisHour - 10 * DAY);
  const opensAt = new Date(thisHour - 3 * DAY);
  const closesAt = new Date(thisHour - 2 * DAY);

  await tx.insert(model.competitions).values({
    id: COMPETITION_ID,
    organizationId: ORGANIZATION_ID,
    slug: COMPETITION_SLUG,
    name: COMPETITION_NAME,
    description: "Fyra ämnen under en höstdag på Södermalm. Inlämningen är stängd och bedömningen pågår.",
    timeZone: "Europe/Stockholm",
    publishedAt,
    opensAt,
    closesAt,
    topicsInSequence: false,
    referencePrefix: "HS",
    referenceDigits: 3,
    referenceMode: "assigned",
    createdAt,
    updatedAt: publishedAt,
  });

  const topicRows = await tx
    .insert(model.topics)
    .values(
      TOPICS.map((name, index) => ({
        competitionId: COMPETITION_ID,
        name,
        position: index + 1,
        createdAt,
        updatedAt: publishedAt,
      })),
    )
    .returning();

  const classRows = await tx
    .insert(model.classes)
    .values(
      CLASSES.map((entry) => ({
        competitionId: COMPETITION_ID,
        name: entry.name,
        description: entry.description,
        firstPosition: entry.first,
        topicCount: entry.count,
        createdAt,
        updatedAt: publishedAt,
      })),
    )
    .returning();

  const divisionRows = await tx
    .insert(model.divisions)
    .values(
      DIVISIONS.map((name) => ({
        competitionId: COMPETITION_ID,
        name,
        createdAt,
        updatedAt: publishedAt,
      })),
    )
    .returning();

  const classByName = new Map(classRows.map((row) => [row.name, row]));
  const divisionByName = new Map(divisionRows.map((row) => [row.name, row]));

  const participantValues: Array<typeof model.participants.$inferInsert> = [
    ...PARTICIPANTS.map((person, index) => {
      const joinedAt = new Date(publishedAt.getTime() + (index + 1) * 4 * HOUR);

      return {
        competitionId: COMPETITION_ID,
        userId: null,
        classId: classByName.get(person.className)!.id,
        divisionId: divisionByName.get(person.divisionName)!.id,
        ...splitName(person.name),
        email: person.email,
        guestTokenHash: randomBytes(32).toString("hex"),
        reference: index + 1,
        source: "self" as const,
        registeredAt: joinedAt,
        termsAcceptedAt: joinedAt,
        createdAt: joinedAt,
        updatedAt: joinedAt,
      };
    }),
    {
      competitionId: COMPETITION_ID,
      userId: owner!.id,
      classId: classByName.get("Heldag")!.id,
      divisionId: divisionByName.get("Kamera")!.id,
      ...splitName(owner!.name || "Anders Andersson"),
      email: ownerEmail,
      guestTokenHash: null,
      reference: PARTICIPANTS.length + 1,
      source: "self" as const,
      registeredAt: publishedAt,
      termsAcceptedAt: publishedAt,
      createdAt: publishedAt,
      updatedAt: publishedAt,
    },
  ];

  const participantRows = await tx.insert(model.participants).values(participantValues).returning();
  const classById = new Map(classRows.map((row) => [row.id, row]));

  const submissionValues = participantRows.flatMap((participant, pIndex) => {
    const entryClass = classById.get(participant.classId!)!;

    const allowedTopics = topicRows.slice(
      entryClass.firstPosition - 1,
      entryClass.firstPosition - 1 + entryClass.topicCount,
    );

    return allowedTopics.map((topic, tIndex) => {
      const submittedAt = new Date(opensAt.getTime() + (tIndex * 3 + 1) * HOUR + (pIndex + 1) * 7 * MINUTE);

      return {
        participantId: participant.id,
        topicId: topic.id,
        createdAt: submittedAt,
        updatedAt: submittedAt,
      };
    });
  });

  const submittedRows = await tx.insert(model.submissions).values(submissionValues).returning();

  await Effect.runPromise(
    Effect.flatMap(ProgressService, (progress) => progress.recordProgress(COMPETITION_ID)).pipe(
      Effect.provide(ProgressService.layer),
      Effect.provide(Db.fromClient(tx)),
    ),
  );

  const participantById = new Map(participantRows.map((row) => [row.id, row]));
  const ownerParticipant = participantRows.find((row) => row.email === ownerEmail)!;

  const seededRounds = new Map<string, { id: string; pool: typeof submittedRows; scores: Map<string, number> }>();
  const roundLinks: Array<{ name: string; state: string; url: string }> = [];
  const jurorLinks: Array<{ round: string; state: string; juror: string; status: string; url: string }> = [];
  const participantBallotLinks: Array<{ round: string; state: string; status: string; url: string }> = [];

  for (const round of ROUNDS) {
    const topicId = round.topic ? topicRows[round.topic - 1]!.id : null;
    const divisionId = round.division ? divisionByName.get(round.division)!.id : null;
    const source = round.source ? seededRounds.get(round.source.round)! : null;

    const openTimeByState: Record<RoundSpec["state"], Date | null> = {
      draft: null,
      closed: new Date(thisHour - 40 * HOUR),
      open: new Date(thisHour - 12 * HOUR),
    };

    const roundOpensAt = openTimeByState[round.state];

    const roundClosesAt =
      round.state === "closed"
        ? new Date(thisHour - 14 * HOUR)
        : round.state === "open" && round.closesInDays
          ? new Date(thisHour + round.closesInDays * DAY)
          : null;

    const [createdRound] = await tx
      .insert(model.judgingRounds)
      .values({
        competitionId: COMPETITION_ID,
        name: round.name,
        voters: round.voters,
        method: round.rules.method,
        maxVotes: round.rules.method === "pick" ? round.rules.maxVotes : null,
        favorite: Boolean(round.rules.favorite),
        scale: round.rules.method === "rating" ? round.rules.scale : null,
        topicId,
        divisionId,
        sourceRoundId: source?.id ?? null,
        opensAt: roundOpensAt,
        closesAt: roundClosesAt,
      })
      .returning();

    roundLinks.push({
      name: round.name,
      state: round.state,
      url: `${WEBSITE_URL}/dashboard/${ORGANIZATION_ID}/events/${COMPETITION_ID}/judging/${createdRound!.id}`,
    });

    const roundPool = source
      ? shuffled(source.pool)
          .sort((a, b) => (source.scores.get(b.id) ?? 0) - (source.scores.get(a.id) ?? 0))
          .slice(0, round.source!.top)
      : round.state === "draft"
        ? []
        : shuffled(
            submittedRows.filter((submission) => {
              const ownerRow = participantById.get(submission.participantId)!;

              return (
                (!topicId || submission.topicId === topicId) && (!divisionId || ownerRow.divisionId === divisionId)
              );
            }),
          );

    const entryIdOf = new Map<string, string>();
    const submissionIdOf = new Map<string, string>();

    if (roundPool.length > 0) {
      const insertedEntries = await tx
        .insert(model.judgingEntries)
        .values(
          roundPool.map((submission, index) => ({
            roundId: createdRound!.id,
            submissionId: submission.id,
            number: index + 1,
          })),
        )
        .returning({ id: model.judgingEntries.id, submissionId: model.judgingEntries.submissionId });

      for (const insertedEntry of insertedEntries) {
        if (insertedEntry.submissionId) {
          entryIdOf.set(insertedEntry.submissionId, insertedEntry.id);
          submissionIdOf.set(insertedEntry.id, insertedEntry.submissionId);
        }
      }
    }

    const voteRows: Array<typeof model.judgingVotes.$inferInsert> = [];

    for (const juror of round.jurors ?? []) {
      const token = await deterministicToken(juror.key);
      const done = juror.progress === 1 && round.state !== "draft";

      const [voter] = await tx
        .insert(model.judgingVoters)
        .values({
          roundId: createdRound!.id,
          name: juror.name,
          email: juror.email,
          tokenHash: await hashToken(token),
          submittedAt: done ? new Date((roundOpensAt ?? now).getTime() + 3 * HOUR) : null,
          revokedAt: juror.revoked ? new Date((roundOpensAt ?? now).getTime() + 2 * HOUR) : null,
        })
        .returning();

      const limit = round.rules.method === "pick" ? round.rules.maxVotes : roundPool.length;
      const voteCount = round.state === "draft" ? 0 : Math.round(Math.min(limit, roundPool.length) * juror.progress);

      shuffled(roundPool)
        .slice(0, voteCount)
        .forEach((submission, index) => {
          voteRows.push({
            roundId: createdRound!.id,
            voterId: voter!.id,
            entryId: entryIdOf.get(submission.id)!,
            value: round.rules.method === "rating" ? 1 + Math.floor(random() ** 0.7 * round.rules.scale) : 1,
            favorite: Boolean(round.rules.favorite) && index === 0,
            note: round.rules.method === "rating" && index % 3 === 0 ? NOTES[index % NOTES.length]! : null,
          });
        });

      const status = juror.revoked
        ? "revoked"
        : done
          ? `submitted (${voteCount})`
          : voteCount > 0
            ? `in progress (${voteCount}/${limit})`
            : "not started";

      jurorLinks.push({
        round: round.name,
        state: round.state,
        juror: juror.name,
        status,
        url: `${WEBSITE_URL}/judge/${token}`,
      });
    }

    if (round.voters === "participants" && round.rules.method === "pick" && roundPool.length > 2) {
      const [first, second, ...rest] = roundPool;
      const tiedOwners = new Set([first!.participantId, second!.participantId]);

      const others = participantRows.filter((participant) => participant.id !== ownerParticipant.id);

      const otherVoters = await tx
        .insert(model.judgingVoters)
        .values(
          others.map((participant) => ({
            roundId: createdRound!.id,
            participantId: participant.id,
            submittedAt:
              round.state === "closed" || random() < (round.turnout ?? 0.6)
                ? new Date((roundOpensAt ?? now).getTime() + 4 * HOUR)
                : null,
          })),
        )
        .returning();

      const [ownerVoter] = await tx
        .insert(model.judgingVoters)
        .values({
          roundId: createdRound!.id,
          participantId: ownerParticipant.id,
          submittedAt: round.ownerVoted ? new Date((roundOpensAt ?? now).getTime() + 2 * HOUR) : null,
        })
        .returning();

      if (round.tie) {
        let firstVotes = 0;
        let secondVotes = 0;

        for (const [index, voter] of otherVoters.entries()) {
          if (tiedOwners.has(voter.participantId!)) {
            const fallback = rest.find((submission) => submission.participantId !== voter.participantId);

            if (fallback) {
              voteRows.push({
                roundId: createdRound!.id,
                voterId: voter.id,
                entryId: entryIdOf.get(fallback.id)!,
                value: 1,
              });
            }

            continue;
          }

          if (firstVotes < 6) {
            firstVotes++;
            voteRows.push({
              roundId: createdRound!.id,
              voterId: voter.id,
              entryId: entryIdOf.get(first!.id)!,
              value: 1,
            });
          } else if (secondVotes < 6) {
            secondVotes++;
            voteRows.push({
              roundId: createdRound!.id,
              voterId: voter.id,
              entryId: entryIdOf.get(second!.id)!,
              value: 1,
            });
          } else {
            const fallback = rest[index % rest.length];

            if (fallback && fallback.participantId !== voter.participantId) {
              voteRows.push({
                roundId: createdRound!.id,
                voterId: voter.id,
                entryId: entryIdOf.get(fallback.id)!,
                value: 1,
              });
            }
          }
        }

        if (round.ownerVoted) {
          const fallback = rest.find((submission) => submission.participantId !== ownerParticipant.id);

          if (fallback) {
            voteRows.push({
              roundId: createdRound!.id,
              voterId: ownerVoter!.id,
              entryId: entryIdOf.get(fallback.id)!,
              value: 1,
            });
          }
        }
      } else {
        const votingCount = Math.round(otherVoters.length * (round.turnout ?? 0.6));

        for (const voter of shuffled(otherVoters).slice(0, votingCount)) {
          const picks = shuffled(
            roundPool.filter((submission) => submission.participantId !== voter.participantId),
          ).slice(0, round.rules.maxVotes);

          for (const submission of picks) {
            voteRows.push({
              roundId: createdRound!.id,
              voterId: voter.id,
              entryId: entryIdOf.get(submission.id)!,
              value: 1,
            });
          }
        }

        if (round.ownerVoted) {
          const pick = roundPool.find((submission) => submission.participantId !== ownerParticipant.id);

          if (pick) {
            voteRows.push({
              roundId: createdRound!.id,
              voterId: ownerVoter!.id,
              entryId: entryIdOf.get(pick.id)!,
              value: 1,
            });
          }
        }
      }

      participantBallotLinks.push({
        round: round.name,
        state: round.state,
        status: round.ownerVoted ? "submitted" : "open to vote",
        url: `${WEBSITE_URL}/e/${COMPETITION_SLUG}/vote/${ownerVoter!.id}`,
      });
    }

    if (voteRows.length > 0) {
      await tx.insert(model.judgingVotes).values(voteRows);
    }

    const scores = new Map<string, number>();

    for (const vote of voteRows) {
      const submissionId = submissionIdOf.get(vote.entryId);

      if (submissionId) {
        scores.set(submissionId, (scores.get(submissionId) ?? 0) + vote.value + (vote.favorite ? 2 : 0));
      }
    }

    seededRounds.set(round.key, { id: createdRound!.id, pool: roundPool, scores });
  }

  return {
    participants: participantRows.length,
    submissions: submittedRows.length,
    rounds: ROUNDS.length,
    roundLinks,
    jurorLinks,
    participantBallotLinks,
  };
});

await pool.end();

const lines = [
  `✓ ${COMPETITION_NAME}: ${output.participants} participants, ${output.submissions} submissions, ${output.rounds} judging rounds`,
  "",
  "Dashboard:",
  `  Judging overview: ${WEBSITE_URL}/dashboard/${ORGANIZATION_ID}/events/${COMPETITION_ID}/judging`,
  ...output.roundLinks.map((round) => `  [${round.state.padEnd(6)}] ${round.name}: ${round.url}`),
  "",
  `Participant voting (signed in as ${ownerEmail}):`,
  `  Live event: ${WEBSITE_URL}/e/${COMPETITION_SLUG}/live`,
  `  Portal:     ${WEBSITE_URL}/portal/${COMPETITION_SLUG}`,
  ...output.participantBallotLinks.map(
    (ballot) => `  [${ballot.state.padEnd(6)}] ${ballot.round} (${ballot.status}): ${ballot.url}`,
  ),
  "",
  "Juror links:",
  ...output.jurorLinks.map(
    (link) => `  [${link.state.padEnd(6)}] ${link.round} · ${link.juror} (${link.status}): ${link.url}`,
  ),
  `  [invalid] Invalid link state: ${WEBSITE_URL}/judge/${JUROR_TOKEN_PREFIX}invalid`,
];

console.log(lines.join("\n"));
