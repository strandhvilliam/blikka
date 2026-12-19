import { randomBytes } from "node:crypto";
import { eq, inArray, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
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

const JURORS = [
  { key: "ingrid", name: "Ingrid Wahl", email: "ingrid.wahl@example.org", progress: 1 },
  { key: "samir", name: "Samir Aziz", email: "samir.aziz@example.org", progress: 0.6 },
  { key: "petra", name: "Petra Lund", email: "petra.lund@example.org", progress: 0 },
] as const;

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
      .select({ id: model.rounds.id })
      .from(model.rounds)
      .where(inArray(model.rounds.competitionId, staleIds));

    const ballotIds = tx
      .select({ id: model.ballots.id })
      .from(model.ballots)
      .where(inArray(model.ballots.roundId, roundIds));

    const participantIds = tx
      .select({ id: model.participants.id })
      .from(model.participants)
      .where(inArray(model.participants.competitionId, staleIds));

    await tx.delete(model.ballotStars).where(inArray(model.ballotStars.ballotId, ballotIds));
    await tx.delete(model.votes).where(inArray(model.votes.ballotId, ballotIds));
    await tx.delete(model.ballots).where(inArray(model.ballots.roundId, roundIds));
    await tx.delete(model.jurors).where(inArray(model.jurors.competitionId, staleIds));
    await tx.delete(model.rounds).where(inArray(model.rounds.competitionId, staleIds));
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
      Effect.provide(ProgressService.layer.pipe(Layer.provide(Db.fromClient(tx)))),
    ),
  );

  const openAt = new Date(thisHour - 12 * HOUR);
  const closeAt = new Date(thisHour + 3 * DAY);

  const [topicRound] = await tx
    .insert(model.rounds)
    .values({
      competitionId: COMPETITION_ID,
      target: "photo",
      splitBy: "topic",
      voters: "jury",
      shortlistSize: 6,
      ranking: "ranked",
      opensAt: openAt,
      closesAt: closeAt,
    })
    .returning();

  const [seriesRound] = await tx
    .insert(model.rounds)
    .values({
      competitionId: COMPETITION_ID,
      target: "series",
      splitBy: "class",
      voters: "jury",
      shortlistSize: 5,
      ranking: "favorite",
      opensAt: openAt,
      closesAt: closeAt,
    })
    .returning();

  const [peerRound] = await tx
    .insert(model.rounds)
    .values({
      competitionId: COMPETITION_ID,
      target: "photo",
      splitBy: "topic",
      voters: "participants",
      shortlistSize: 1,
      ranking: "none",
      opensAt: openAt,
      closesAt: closeAt,
    })
    .returning();

  const jurorLinks: Array<{ juror: string; url: string }> = [];
  const voteRows: Array<typeof model.votes.$inferInsert> = [];
  const starRows: Array<typeof model.ballotStars.$inferInsert> = [];

  for (const jurorSpec of JURORS) {
    const token = await deterministicToken(jurorSpec.key);

    const [insertedJuror] = await tx
      .insert(model.jurors)
      .values({
        competitionId: COMPETITION_ID,
        name: jurorSpec.name,
        email: jurorSpec.email,
        tokenHash: await hashToken(token),
      })
      .returning();

    jurorLinks.push({ juror: jurorSpec.name, url: `${WEBSITE_URL}/judge/${token}` });

    for (const topic of topicRows) {
      const done = jurorSpec.progress === 1;

      const [ballot] = await tx
        .insert(model.ballots)
        .values({
          roundId: topicRound!.id,
          jurorId: insertedJuror!.id,
          topicId: topic.id,
          submittedAt: done ? new Date(openAt.getTime() + 3 * HOUR) : null,
        })
        .returning();

      const poolForTopic = submittedRows.filter((row) => row.topicId === topic.id);
      const countToPick = Math.round(Math.min(6, poolForTopic.length) * jurorSpec.progress);

      shuffled(poolForTopic)
        .slice(0, countToPick)
        .forEach((submission, index) => {
          voteRows.push({
            ballotId: ballot!.id,
            submissionId: submission.id,
            rank: index + 1,
            note: index % 3 === 0 ? NOTES[index % NOTES.length]! : null,
          });
          starRows.push({
            ballotId: ballot!.id,
            submissionId: submission.id,
            stars: Math.max(3, 5 - Math.floor(index / 2)),
          });
        });
    }

    for (const entryClass of classRows) {
      const done = jurorSpec.progress === 1;

      const [ballot] = await tx
        .insert(model.ballots)
        .values({
          roundId: seriesRound!.id,
          jurorId: insertedJuror!.id,
          classId: entryClass.id,
          submittedAt: done ? new Date(openAt.getTime() + 4 * HOUR) : null,
        })
        .returning();

      const poolForClass = participantRows.filter((row) => row.classId === entryClass.id);
      const countToPick = Math.round(Math.min(5, poolForClass.length) * jurorSpec.progress);

      shuffled(poolForClass)
        .slice(0, countToPick)
        .forEach((participant, index) => {
          voteRows.push({
            ballotId: ballot!.id,
            participantId: participant.id,
            rank: index === 0 ? 1 : null,
            note: index === 0 ? NOTES[0] : null,
          });
        });
    }
  }

  const ownerParticipant = participantRows.find((row) => row.email === ownerEmail)!;
  const participantBallotLinks: Array<{ topic: string; url: string }> = [];

  for (const topic of topicRows) {
    const [ownerBallot] = await tx
      .insert(model.ballots)
      .values({
        roundId: peerRound!.id,
        participantId: ownerParticipant.id,
        topicId: topic.id,
      })
      .returning();

    participantBallotLinks.push({
      topic: `${topic.position}. ${topic.name}`,
      url: `${WEBSITE_URL}/e/${COMPETITION_SLUG}/vote/${ownerBallot!.id}`,
    });
  }

  if (voteRows.length > 0) {
    await tx.insert(model.votes).values(voteRows);
  }

  if (starRows.length > 0) {
    await tx.insert(model.ballotStars).values(starRows);
  }

  return {
    participants: participantRows.length,
    submissions: submittedRows.length,
    jurorLinks,
    participantBallotLinks,
    topicRoundId: topicRound!.id,
    seriesRoundId: seriesRound!.id,
    peerRoundId: peerRound!.id,
  };
});

await pool.end();

const lines = [
  `✓ ${COMPETITION_NAME}: ${output.participants} participants, ${output.submissions} submissions`,
  "",
  "Dashboard:",
  `  Judging overview: ${WEBSITE_URL}/dashboard/${ORGANIZATION_ID}/events/${COMPETITION_ID}/judging`,
  "",
  `Participant voting (signed in as ${ownerEmail}):`,
  ...output.participantBallotLinks.map((ballot) => `  ${ballot.topic}: ${ballot.url}`),
  "",
  "Juror links:",
  ...output.jurorLinks.map((link) => `  ${link.juror}: ${link.url}`),
  `  Invalid link: ${WEBSITE_URL}/judge/${JUROR_TOKEN_PREFIX}invalid`,
];

console.log(lines.join("\n"));
