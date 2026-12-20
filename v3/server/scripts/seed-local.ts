import { RECOMMENDED_VALIDATION_RULES } from "@blikka/photos/validate";
import { eq, notInArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Pool } from "pg";
import { JUROR_TOKEN_PREFIX } from "../src/auth/BallotSession.ts";
import { GUEST_TOKEN_PREFIX } from "../src/auth/LiveSession.ts";
import { hashToken } from "../src/auth/tokens.ts";
import { Db } from "../src/db/Db.ts";
import * as model from "../src/db/model.ts";
import { splitName } from "../src/participants/name.ts";
import { ProgressService } from "../src/participants/ProgressService.ts";
import {
  CAMERA_PROFILES,
  type CameraProfile,
  loadSamplePhotoAssets,
  PHONE_PROFILES,
  prepareSeedJpeg,
  runWithConcurrency,
  uploadParticipantPhotos,
} from "./seedPhotos.ts";

const LOCAL_DATABASE_URL = "postgres://postgres:postgres@localhost:5433/blikka";
const API_URL = "http://localhost:1337";
const WEBSITE_URL = "http://localhost:5173";

const ORGANIZATION_ID = "5eed0000-0000-7000-8000-000000000001";
const HOSTSALONG_ID = "5eed0000-0000-7000-8000-000000000200";
const BY_CAMERA_ID = "5eed0000-0000-7000-8000-000000000201";
const FOTOMARATON_ID = "5eed0000-0000-7000-8000-000000000202";

const ownerEmail = (process.argv[2] ?? "strandh.villiam@gmail.com").toLowerCase();
const preservedEmails = Array.from(new Set([ownerEmail, "strandh.villiam@gmail.com", "villiam@helgelabs.com"]));

let rngState = 20261220;

const random = () => {
  rngState = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const shuffled = <T>(items: ReadonlyArray<T>) =>
  items
    .map((item) => ({ item, key: random() }))
    .sort((a, b) => a.key - b.key)
    .map(({ item }) => item);

const deterministicJurorToken = async (label: string) =>
  `${JUROR_TOKEN_PREFIX}${await hashToken(`seed-local:juror:${label}`)}`;

const deterministicGuestToken = async (label: string) =>
  `${GUEST_TOKEN_PREFIX}${await hashToken(`seed-local:guest:${label}`)}`;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const now = new Date();
const thisHour = Math.floor(now.getTime() / HOUR) * HOUR;

const PHOTOGRAPHERS = [
  { name: "Anna Lindqvist", email: "anna.lindqvist@example.com", division: "Kamera" as const },
  { name: "Erik Sjöberg", email: "erik.sjoberg@example.com", division: "Kamera" as const },
  { name: "Maja Engström", email: "maja.engstrom@example.org", division: "Kamera" as const },
  { name: "Oskar Berg", email: "oskar.berg@example.com", division: "Mobil" as const },
  { name: "Linnea Holm", email: "linnea.holm@example.net", division: "Kamera" as const },
  { name: "Filip Wallin", email: "filip.wallin@example.com", division: "Kamera" as const },
  { name: "Frida Nyström", email: "frida.nystrom@example.org", division: "Mobil" as const },
  { name: "Hugo Björk", email: "hugo.bjork@example.com", division: "Kamera" as const },
  { name: "Tove Ek", email: "tove.ek@example.net", division: "Mobil" as const },
  { name: "Amir Hassan", email: "amir.hassan@example.com", division: "Kamera" as const },
  { name: "Aino Korhonen", email: "aino.korhonen@example.org", division: "Mobil" as const },
  { name: "Mateo García", email: "mateo.garcia@example.com", division: "Kamera" as const },
  { name: "Astrid Falk", email: "astrid.falk@example.net", division: "Kamera" as const },
  { name: "Kenji Tanaka", email: "kenji.tanaka@example.com", division: "Mobil" as const },
  { name: "Noor Ahmed", email: "noor.ahmed@example.org", division: "Kamera" as const },
  { name: "Greta Åström", email: "greta.astrom@example.com", division: "Mobil" as const },
  { name: "Tomas Novak", email: "tomas.novak@example.net", division: "Kamera" as const },
  { name: "Vera Blom", email: "vera.blom@example.com", division: "Mobil" as const },
] as const;

const JURY_NOTES = [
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

const cameraFor = (division: "Kamera" | "Mobil", index: number): CameraProfile =>
  division === "Mobil"
    ? PHONE_PROFILES[index % PHONE_PROFILES.length]!
    : CAMERA_PROFILES[index % CAMERA_PROFILES.length]!;

const assets = loadSamplePhotoAssets();

// Verify local API is reachable before clearing anything.
const healthCheck = await fetch(`${API_URL}/openapi.json`).catch(() => null);

if (!healthCheck || !healthCheck.ok) {
  console.error(`Local API is not reachable at ${API_URL}. Start 'bun run dev' inside v3/ before seeding.`);
  process.exit(1);
}

const pool = new Pool({ connectionString: LOCAL_DATABASE_URL, max: 4 });
const db = drizzle({ client: pool });

const recordProgress = async (competitionId: string) => {
  await Effect.runPromise(
    Effect.flatMap(ProgressService, (progress) => progress.recordProgress(competitionId)).pipe(
      Effect.provide(ProgressService.layer.pipe(Layer.provide(Db.fromClient(db)))),
    ),
  );
};

// 1. Clear all old seeded/test domain data while preserving real user accounts and active sessions.
console.log("Clearing old local database records (preserving real user accounts & sessions)...");

const { owner, preservedAdmins } = await db.transaction(async (tx) => {
  await tx.delete(model.ballotStars);
  await tx.delete(model.votes);
  await tx.delete(model.ballots);
  await tx.delete(model.roundJurors);
  await tx.delete(model.roundEntries);
  await tx.delete(model.jurors);
  await tx.delete(model.rounds);
  await tx.delete(model.validationFindings);
  await tx.delete(model.contactSheets);
  await tx.delete(model.exports);
  await tx.delete(model.submissions);
  await tx.delete(model.photos);
  await tx.delete(model.participants);
  await tx.delete(model.competitionSponsors);
  await tx.delete(model.topics);
  await tx.delete(model.classes);
  await tx.delete(model.divisions);
  await tx.delete(model.competitions);
  await tx.delete(model.sponsors);
  await tx.delete(model.organizationInvitations);
  await tx.delete(model.organizationMembers);
  await tx.delete(model.organizations);
  await tx.delete(model.user).where(notInArray(model.user.email, preservedEmails));

  const [ensuredOwner] = await tx
    .insert(model.user)
    .values({ name: "Villiam Strandh", email: ownerEmail, emailVerified: true })
    .onConflictDoUpdate({ target: model.user.email, set: { emailVerified: true } })
    .returning();

  const allPreserved = await tx.select().from(model.user);
  const otherAdmins = allPreserved.filter((u) => u.id !== ensuredOwner!.id);

  await tx.insert(model.organizations).values({
    id: ORGANIZATION_ID,
    slug: "sodermalms-fotoklubb",
    name: "Södermalms Fotoklubb",
    createdAt: new Date(thisHour - 30 * DAY),
    updatedAt: now,
  });

  await tx.insert(model.organizationMembers).values([
    {
      organizationId: ORGANIZATION_ID,
      userId: ensuredOwner!.id,
      role: "owner",
      createdAt: new Date(thisHour - 30 * DAY),
    },
    ...otherAdmins.map((admin) => ({
      organizationId: ORGANIZATION_ID,
      userId: admin.id,
      role: "admin" as const,
      createdAt: new Date(thisHour - 30 * DAY),
    })),
  ]);

  return { owner: ensuredOwner!, preservedAdmins: otherAdmins };
});

console.log(`Organization ready: Södermalms Fotoklubb (owner: ${owner.email}, admins: ${preservedAdmins.length})`);

// ---------------------------------------------------------------------------
// Competition 1: Höstsalong 2026 (closed 4-topic marathon in active judging)
// ---------------------------------------------------------------------------
console.log("Seeding Höstsalong 2026 (uploading real photos via local API)...");

const hsCreatedAt = new Date(thisHour - 14 * DAY);
const hsPublishedAt = new Date(thisHour - 10 * DAY);
const hsOpensAt = new Date(thisHour - 3 * DAY);
const hsActualClosesAt = new Date(thisHour - 1 * DAY);
const hsTempClosesAt = new Date(now.getTime() + 2 * HOUR);

await db.insert(model.competitions).values({
  id: HOSTSALONG_ID,
  organizationId: ORGANIZATION_ID,
  slug: "hostsalong-2026",
  name: "Höstsalong 2026",
  description: "Fyra ämnen under en höstdag på Södermalm. Inlämningen är stängd och bedömningen pågår.",
  timeZone: "Europe/Stockholm",
  publishedAt: hsPublishedAt,
  opensAt: hsOpensAt,
  closesAt: hsTempClosesAt,
  topicsInSequence: false,
  referencePrefix: "HS",
  referenceDigits: 3,
  referenceMode: "assigned",
  validationRules: RECOMMENDED_VALIDATION_RULES,
  createdAt: hsCreatedAt,
  updatedAt: hsPublishedAt,
});

const hsTopics = await db
  .insert(model.topics)
  .values(
    (["Morgonljus", "Spegling", "I rörelse", "Skuggor"] as const).map((name, index) => ({
      competitionId: HOSTSALONG_ID,
      name,
      position: index + 1,
      createdAt: hsCreatedAt,
      updatedAt: hsPublishedAt,
    })),
  )
  .returning();

const hsClasses = await db
  .insert(model.classes)
  .values([
    {
      competitionId: HOSTSALONG_ID,
      name: "Heldag",
      description: "Alla fyra ämnen under dagen.",
      firstPosition: 1,
      topicCount: 4,
      createdAt: hsCreatedAt,
      updatedAt: hsPublishedAt,
    },
    {
      competitionId: HOSTSALONG_ID,
      name: "Halvdag",
      description: "De två första ämnena.",
      firstPosition: 1,
      topicCount: 2,
      createdAt: hsCreatedAt,
      updatedAt: hsPublishedAt,
    },
  ])
  .returning();

const hsDivisions = await db
  .insert(model.divisions)
  .values([
    { competitionId: HOSTSALONG_ID, name: "Kamera", icon: "camera", createdAt: hsCreatedAt, updatedAt: hsPublishedAt },
    {
      competitionId: HOSTSALONG_ID,
      name: "Mobil",
      icon: "smartphone",
      createdAt: hsCreatedAt,
      updatedAt: hsPublishedAt,
    },
  ])
  .returning();

const hsClassByName = new Map(hsClasses.map((row) => [row.name, row]));
const hsDivisionByName = new Map(hsDivisions.map((row) => [row.name, row]));

type SeedParticipantPlan = {
  readonly name: string;
  readonly email: string;
  readonly userId: string | null;
  readonly className: "Heldag" | "Halvdag";
  readonly division: "Kamera" | "Mobil";
  readonly reference: number;
  readonly guestToken: string;
  readonly joinedAt: Date;
};

const hsPlans: Array<SeedParticipantPlan> = [
  ...(await Promise.all(
    PHOTOGRAPHERS.map(async (person, index): Promise<SeedParticipantPlan> => ({
      name: person.name,
      email: person.email,
      userId: null,
      className: index % 5 === 4 ? "Halvdag" : "Heldag",
      division: person.division,
      reference: index + 1,
      guestToken: await deterministicGuestToken(`hs-${index + 1}`),
      joinedAt: new Date(hsPublishedAt.getTime() + (index + 1) * 4 * HOUR),
    })),
  )),
  {
    name: owner.name || "Villiam Strandh",
    email: owner.email,
    userId: owner.id,
    className: "Heldag",
    division: "Kamera",
    reference: PHOTOGRAPHERS.length + 1,
    guestToken: await deterministicGuestToken("hs-owner"),
    joinedAt: hsPublishedAt,
  },
];

const hsParticipants = await db
  .insert(model.participants)
  .values(
    await Promise.all(
      hsPlans.map(async (plan) => ({
        competitionId: HOSTSALONG_ID,
        userId: plan.userId,
        classId: hsClassByName.get(plan.className)!.id,
        divisionId: hsDivisionByName.get(plan.division)!.id,
        ...splitName(plan.name),
        email: plan.email,
        guestTokenHash: await hashToken(plan.guestToken),
        reference: plan.reference,
        source: "self" as const,
        registeredAt: plan.joinedAt,
        termsAcceptedAt: plan.joinedAt,
        createdAt: plan.joinedAt,
        updatedAt: plan.joinedAt,
      })),
    ),
  )
  .returning();

let hsUploadedCount = 0;

await runWithConcurrency(hsParticipants, 4, async (participant, pIndex) => {
  const plan = hsPlans[pIndex]!;
  const topicCount = plan.className === "Halvdag" ? 2 : 4;
  const baseCamera = cameraFor(plan.division, pIndex);

  const items = hsTopics.slice(0, topicCount).map((topic, tIndex) => {
    const asset = assets[(pIndex * 5 + tIndex * 3) % assets.length]!;
    const takenAt = new Date(hsOpensAt.getTime() + (tIndex * 4 + 1) * HOUR + (pIndex + 1) * 7 * MINUTE);

    // Three intentional validation cases so the organizer Validations view shows real findings.
    const stripExif = pIndex === 5 && tIndex === 1;
    const editedSoftware = pIndex === 2 && tIndex === 1 ? "Adobe Photoshop 26.0 (Macintosh)" : undefined;

    const altCamera =
      pIndex === 3 && tIndex === 2 ? CAMERA_PROFILES[(pIndex + 2) % CAMERA_PROFILES.length]! : baseCamera;

    const bytes = prepareSeedJpeg(asset.bytes, {
      seedKey: `hs:${participant.reference}:t${topic.position}:${asset.name}`,
      exif: stripExif
        ? null
        : {
            camera: altCamera,
            takenAt,
            softwareOverride: editedSoftware,
          },
    });

    return { topicId: topic.id, bytes, takenAt };
  });

  const committed = await uploadParticipantPhotos({
    apiUrl: API_URL,
    participantId: participant.id,
    guestToken: plan.guestToken,
    items: items.map(({ topicId, bytes }) => ({ topicId, bytes })),
  });

  hsUploadedCount += committed.length;

  // Backdate submission timestamps to match the competition day.
  for (const row of committed) {
    const match = items.find((item) => item.topicId === row.topic_id);

    if (match) {
      const submittedAt = new Date(match.takenAt.getTime() + 18 * MINUTE);
      await db
        .update(model.submissions)
        .set({ createdAt: submittedAt, updatedAt: submittedAt })
        .where(eq(model.submissions.id, row.submission_id));
    }
  }
});

// Close Höstsalong 2026 and clear temporary guest token from the signed-in owner participant.
await db.update(model.competitions).set({ closesAt: hsActualClosesAt }).where(eq(model.competitions.id, HOSTSALONG_ID));

await db
  .update(model.participants)
  .set({ guestTokenHash: null })
  .where(eq(model.participants.id, hsParticipants[hsParticipants.length - 1]!.id));

await recordProgress(HOSTSALONG_ID);

const hsSubmissions = await db
  .select()
  .from(model.submissions)
  .innerJoin(model.participants, eq(model.participants.id, model.submissions.participantId))
  .where(eq(model.participants.competitionId, HOSTSALONG_ID));

const hsOpenAt = new Date(thisHour - 12 * HOUR);
const hsCloseAt = new Date(thisHour + 3 * DAY);

let roundPos = 1;

const hsTopicRounds = await db
  .insert(model.rounds)
  .values(
    hsTopics.map((topic) => ({
      competitionId: HOSTSALONG_ID,
      name: `${topic.position}. ${topic.name}`,
      position: roundPos++,
      voters: "jury" as const,
      status: "open" as const,
      target: "photo" as const,
      scope: "topic" as const,
      topicId: topic.id,
      shortlistSize: 6,
      ranking: "ranked" as const,
      openedAt: hsOpenAt,
      closesAt: hsCloseAt,
    })),
  )
  .returning();

const hsSeriesRounds = await db
  .insert(model.rounds)
  .values(
    hsClasses.map((entryClass) => ({
      competitionId: HOSTSALONG_ID,
      name: entryClass.name,
      position: roundPos++,
      voters: "jury" as const,
      status: "open" as const,
      target: "series" as const,
      scope: "class" as const,
      classId: entryClass.id,
      shortlistSize: 5,
      ranking: "favorite" as const,
      openedAt: hsOpenAt,
      closesAt: hsCloseAt,
    })),
  )
  .returning();

const [hsPeerRound] = await db
  .insert(model.rounds)
  .values({
    competitionId: HOSTSALONG_ID,
    name: "Participant vote",
    position: roundPos++,
    voters: "participants",
    status: "open",
    target: "photo",
    scope: "all",
    shortlistSize: 1,
    ranking: "none",
    openedAt: hsOpenAt,
    closesAt: hsCloseAt,
  })
  .returning();

const entriesByRound = new Map<string, Array<{ id: string; participantId: string; submissionId: string | null }>>();

for (const round of hsTopicRounds) {
  const poolForTopic = shuffled(hsSubmissions.filter((row) => row.submissions.topicId === round.topicId));

  const inserted = await db
    .insert(model.roundEntries)
    .values(
      poolForTopic.map((row, index) => ({
        roundId: round.id,
        participantId: row.submissions.participantId,
        submissionId: row.submissions.id,
        entryNumber: index + 1,
        position: index + 1,
      })),
    )
    .returning({
      id: model.roundEntries.id,
      participantId: model.roundEntries.participantId,
      submissionId: model.roundEntries.submissionId,
    });

  entriesByRound.set(round.id, inserted);
}

for (const round of hsSeriesRounds) {
  const poolForClass = shuffled(hsParticipants.filter((row) => row.classId === round.classId));

  const inserted = await db
    .insert(model.roundEntries)
    .values(
      poolForClass.map((participant, index) => ({
        roundId: round.id,
        participantId: participant.id,
        submissionId: null,
        entryNumber: index + 1,
        position: index + 1,
      })),
    )
    .returning({
      id: model.roundEntries.id,
      participantId: model.roundEntries.participantId,
      submissionId: model.roundEntries.submissionId,
    });

  entriesByRound.set(round.id, inserted);
}

await db.insert(model.roundEntries).values(
  shuffled(hsSubmissions).map((row, index) => ({
    roundId: hsPeerRound!.id,
    participantId: row.submissions.participantId,
    submissionId: row.submissions.id,
    entryNumber: index + 1,
    position: index + 1,
  })),
);

const jurorLinks: Array<{ readonly juror: string; readonly url: string }> = [];
const voteRows: Array<typeof model.votes.$inferInsert> = [];
const starRows: Array<typeof model.ballotStars.$inferInsert> = [];

for (const jurorSpec of JURORS) {
  const token = await deterministicJurorToken(jurorSpec.key);

  const [insertedJuror] = await db
    .insert(model.jurors)
    .values({
      competitionId: HOSTSALONG_ID,
      name: jurorSpec.name,
      email: jurorSpec.email,
      tokenHash: await hashToken(token),
      invitedAt: hsOpenAt,
      lastSeenAt: jurorSpec.progress > 0 ? new Date(hsOpenAt.getTime() + 2 * HOUR) : null,
    })
    .returning();

  jurorLinks.push({ juror: jurorSpec.name, url: `${WEBSITE_URL}/judge/${token}` });

  const assignedRounds = [...hsTopicRounds, ...hsSeriesRounds];

  await db.insert(model.roundJurors).values(
    assignedRounds.map((round) => ({
      roundId: round.id,
      jurorId: insertedJuror!.id,
    })),
  );

  for (const round of hsTopicRounds) {
    if (jurorSpec.progress === 0) {
      continue;
    }

    const done = jurorSpec.progress === 1;

    const [ballot] = await db
      .insert(model.ballots)
      .values({
        roundId: round.id,
        jurorId: insertedJuror!.id,
        submittedAt: done ? new Date(hsOpenAt.getTime() + 3 * HOUR) : null,
      })
      .returning();

    const poolEntries = entriesByRound.get(round.id) ?? [];
    const countToPick = Math.round(Math.min(6, poolEntries.length) * jurorSpec.progress);

    shuffled(poolEntries)
      .slice(0, countToPick)
      .forEach((entry, index) => {
        voteRows.push({
          ballotId: ballot!.id,
          entryId: entry.id,
          rank: index + 1,
          note: index % 3 === 0 ? JURY_NOTES[index % JURY_NOTES.length]! : null,
        });
        starRows.push({
          ballotId: ballot!.id,
          entryId: entry.id,
          stars: Math.max(3, 5 - Math.floor(index / 2)),
        });
      });
  }

  for (const round of hsSeriesRounds) {
    if (jurorSpec.progress === 0) {
      continue;
    }

    const done = jurorSpec.progress === 1;

    const [ballot] = await db
      .insert(model.ballots)
      .values({
        roundId: round.id,
        jurorId: insertedJuror!.id,
        submittedAt: done ? new Date(hsOpenAt.getTime() + 4 * HOUR) : null,
      })
      .returning();

    const poolEntries = entriesByRound.get(round.id) ?? [];
    const countToPick = Math.round(Math.min(5, poolEntries.length) * jurorSpec.progress);

    shuffled(poolEntries)
      .slice(0, countToPick)
      .forEach((entry, index) => {
        voteRows.push({
          ballotId: ballot!.id,
          entryId: entry.id,
          rank: index === 0 ? 1 : null,
          note: index === 0 ? JURY_NOTES[0] : null,
        });
      });
  }
}

if (voteRows.length > 0) {
  await db.insert(model.votes).values(voteRows);
}

if (starRows.length > 0) {
  await db.insert(model.ballotStars).values(starRows);
}

// ---------------------------------------------------------------------------
// Competition 2: By Camera – Gatuljus (live single-topic room event)
// ---------------------------------------------------------------------------
console.log("Seeding By Camera – Gatuljus (uploading real photos via local API)...");

const bcCreatedAt = new Date(thisHour - 4 * DAY);
const bcPublishedAt = new Date(thisHour - 2 * DAY);
const bcOpensAt = new Date(now.getTime() - 90 * MINUTE);
const bcClosesAt = new Date(now.getTime() + 3 * HOUR);

await db.insert(model.competitions).values({
  id: BY_CAMERA_ID,
  organizationId: ORGANIZATION_ID,
  slug: "by-camera-gatuljus",
  name: "By Camera – Gatuljus",
  description: "Kvällspromenad runt Slussen och Mariatorget. Ett ämne, en bild, publikröstning direkt efteråt.",
  timeZone: "Europe/Stockholm",
  publishedAt: bcPublishedAt,
  opensAt: bcOpensAt,
  closesAt: bcClosesAt,
  topicsInSequence: false,
  referencePrefix: "BC",
  referenceDigits: 3,
  referenceMode: "assigned",
  createdAt: bcCreatedAt,
  updatedAt: bcPublishedAt,
});

const [bcTopic] = await db
  .insert(model.topics)
  .values({
    competitionId: BY_CAMERA_ID,
    name: "Gatuljus i skymning",
    position: 1,
    createdAt: bcCreatedAt,
    updatedAt: bcPublishedAt,
  })
  .returning();

const bcPeople = PHOTOGRAPHERS.slice(0, 14);

type BcPlan = {
  readonly name: string;
  readonly email: string;
  readonly userId: string | null;
  readonly division: "Kamera" | "Mobil";
  readonly reference: number;
  readonly guestToken: string;
  readonly joinedAt: Date;
  readonly shouldUpload: boolean;
};

const bcPlans: Array<BcPlan> = [
  ...(await Promise.all(
    bcPeople.map(async (person, index): Promise<BcPlan> => ({
      name: person.name,
      email: person.email,
      userId: null,
      division: person.division,
      reference: index + 1,
      guestToken: await deterministicGuestToken(`bc-${index + 1}`),
      joinedAt: new Date(bcOpensAt.getTime() + (index + 1) * 3 * MINUTE),
      shouldUpload: index < 11,
    })),
  )),
  {
    name: owner.name || "Villiam Strandh",
    email: owner.email,
    userId: owner.id,
    division: "Kamera" as const,
    reference: bcPeople.length + 1,
    guestToken: await deterministicGuestToken("bc-owner"),
    joinedAt: new Date(bcOpensAt.getTime() + 2 * MINUTE),
    shouldUpload: true,
  },
];

const bcParticipants = await db
  .insert(model.participants)
  .values(
    await Promise.all(
      bcPlans.map(async (plan) => ({
        competitionId: BY_CAMERA_ID,
        userId: plan.userId,
        ...splitName(plan.name),
        email: plan.email,
        guestTokenHash: await hashToken(plan.guestToken),
        reference: plan.reference,
        source: "self" as const,
        registeredAt: plan.joinedAt,
        termsAcceptedAt: plan.joinedAt,
        createdAt: plan.joinedAt,
        updatedAt: plan.joinedAt,
      })),
    ),
  )
  .returning();

let bcUploadedCount = 0;

await runWithConcurrency(bcParticipants, 4, async (participant, pIndex) => {
  const plan = bcPlans[pIndex]!;

  if (!plan.shouldUpload) {
    return;
  }

  const asset = assets[(pIndex + 4) % assets.length]!;
  const takenAt = new Date(bcOpensAt.getTime() + (pIndex + 2) * 5 * MINUTE);

  const bytes = prepareSeedJpeg(asset.bytes, {
    seedKey: `bc:${participant.reference}:${asset.name}`,
    exif: {
      camera: cameraFor(plan.division, pIndex + 1),
      takenAt,
    },
  });

  const committed = await uploadParticipantPhotos({
    apiUrl: API_URL,
    participantId: participant.id,
    guestToken: plan.guestToken,
    items: [{ topicId: bcTopic!.id, bytes }],
  });

  bcUploadedCount += committed.length;

  for (const row of committed) {
    const submittedAt = new Date(takenAt.getTime() + 6 * MINUTE);
    await db
      .update(model.submissions)
      .set({ createdAt: submittedAt, updatedAt: submittedAt })
      .where(eq(model.submissions.id, row.submission_id));
  }
});

await db
  .update(model.participants)
  .set({ guestTokenHash: null })
  .where(eq(model.participants.id, bcParticipants[bcParticipants.length - 1]!.id));

await recordProgress(BY_CAMERA_ID);

// Open a live peer vote round on By Camera with a few votes already cast.
const bcSubmissions = await db
  .select()
  .from(model.submissions)
  .innerJoin(model.participants, eq(model.participants.id, model.submissions.participantId))
  .where(eq(model.participants.competitionId, BY_CAMERA_ID));

const [bcPeerRound] = await db
  .insert(model.rounds)
  .values({
    competitionId: BY_CAMERA_ID,
    name: "Kvällens favorit",
    position: 1,
    voters: "participants",
    status: "open",
    target: "photo",
    scope: "all",
    shortlistSize: 1,
    ranking: "none",
    openedAt: new Date(now.getTime() - 15 * MINUTE),
    closesAt: new Date(now.getTime() + 2 * HOUR),
  })
  .returning();

const bcEntries = await db
  .insert(model.roundEntries)
  .values(
    shuffled(bcSubmissions).map((row, index) => ({
      roundId: bcPeerRound!.id,
      participantId: row.submissions.participantId,
      submissionId: row.submissions.id,
      entryNumber: index + 1,
      position: index + 1,
    })),
  )
  .returning();

for (const voter of bcParticipants.slice(0, 5)) {
  const candidate = bcEntries.find((entry) => entry.participantId !== voter.id);

  if (!candidate) {
    continue;
  }

  const [ballot] = await db
    .insert(model.ballots)
    .values({
      roundId: bcPeerRound!.id,
      participantId: voter.id,
      submittedAt: new Date(now.getTime() - 5 * MINUTE),
    })
    .returning();

  await db.insert(model.votes).values({
    ballotId: ballot!.id,
    entryId: candidate.id,
    rank: null,
    note: null,
  });
}

// ---------------------------------------------------------------------------
// Competition 3: Fotomaraton 2026 (live 8-topic sequential marathon)
// ---------------------------------------------------------------------------
console.log("Seeding Fotomaraton 2026 (uploading real photos via local API)...");

const fmCreatedAt = new Date(thisHour - 20 * DAY);
const fmPublishedAt = new Date(thisHour - 12 * DAY);
const fmOpensAt = new Date(now.getTime() - 4 * HOUR);
const fmClosesAt = new Date(now.getTime() + 5 * HOUR);

await db.insert(model.competitions).values({
  id: FOTOMARATON_ID,
  organizationId: ORGANIZATION_ID,
  slug: "fotomaraton-2026",
  name: "Fotomaraton 2026",
  description: "Åtta ämnen i följd genom Stockholm. Nya teman låses upp allt eftersom du laddar upp.",
  timeZone: "Europe/Stockholm",
  publishedAt: fmPublishedAt,
  opensAt: fmOpensAt,
  closesAt: fmClosesAt,
  topicsInSequence: true,
  referencePrefix: "FM",
  referenceDigits: 4,
  referenceMode: "assigned",
  validationRules: RECOMMENDED_VALIDATION_RULES,
  createdAt: fmCreatedAt,
  updatedAt: fmPublishedAt,
});

const fmTopicNames = [
  "Morgonljus",
  "Spegling",
  "Linjer",
  "Något som väntar",
  "I rörelse",
  "Kontrast",
  "Bakom glas",
  "Skymning",
] as const;

const fmTopics = await db
  .insert(model.topics)
  .values(
    fmTopicNames.map((name, index) => ({
      competitionId: FOTOMARATON_ID,
      name,
      position: index + 1,
      createdAt: fmCreatedAt,
      updatedAt: fmPublishedAt,
    })),
  )
  .returning();

const fmClasses = await db
  .insert(model.classes)
  .values([
    {
      competitionId: FOTOMARATON_ID,
      name: "8 timmar",
      description: "Alla åtta ämnen i ordning.",
      firstPosition: 1,
      topicCount: 8,
      createdAt: fmCreatedAt,
      updatedAt: fmPublishedAt,
    },
    {
      competitionId: FOTOMARATON_ID,
      name: "4 timmar",
      description: "De fyra första ämnena.",
      firstPosition: 1,
      topicCount: 4,
      createdAt: fmCreatedAt,
      updatedAt: fmPublishedAt,
    },
  ])
  .returning();

const fmDivisions = await db
  .insert(model.divisions)
  .values([
    { competitionId: FOTOMARATON_ID, name: "Kamera", icon: "camera", createdAt: fmCreatedAt, updatedAt: fmPublishedAt },
    {
      competitionId: FOTOMARATON_ID,
      name: "Mobil",
      icon: "smartphone",
      createdAt: fmCreatedAt,
      updatedAt: fmPublishedAt,
    },
  ])
  .returning();

const fmClassByName = new Map(fmClasses.map((row) => [row.name, row]));
const fmDivisionByName = new Map(fmDivisions.map((row) => [row.name, row]));
const fmPeople = PHOTOGRAPHERS.slice(0, 15);

type FmPlan = {
  readonly name: string;
  readonly email: string;
  readonly userId: string | null;
  readonly className: "8 timmar" | "4 timmar";
  readonly division: "Kamera" | "Mobil";
  readonly reference: number;
  readonly guestToken: string;
  readonly joinedAt: Date;
  readonly uploadCount: number;
};

const fmPlans: Array<FmPlan> = [
  ...(await Promise.all(
    fmPeople.map(async (person, index): Promise<FmPlan> => {
      const isShort = index % 4 === 3;
      const maxTopics = isShort ? 4 : 8;
      // Realistic spread: some finished, some midway, two just registered.
      const uploadCount = index >= 13 ? 0 : index < 4 ? maxTopics : Math.min(maxTopics, 2 + (index % 5));

      return {
        name: person.name,
        email: person.email,
        userId: null,
        className: isShort ? "4 timmar" : "8 timmar",
        division: person.division,
        reference: index + 1,
        guestToken: await deterministicGuestToken(`fm-${index + 1}`),
        joinedAt: new Date(fmPublishedAt.getTime() + (index + 1) * 5 * HOUR),
        uploadCount,
      };
    }),
  )),
  {
    name: owner.name || "Villiam Strandh",
    email: owner.email,
    userId: owner.id,
    className: "8 timmar" as const,
    division: "Kamera" as const,
    reference: fmPeople.length + 1,
    guestToken: await deterministicGuestToken("fm-owner"),
    joinedAt: fmPublishedAt,
    uploadCount: 4,
  },
];

const fmParticipants = await db
  .insert(model.participants)
  .values(
    await Promise.all(
      fmPlans.map(async (plan) => ({
        competitionId: FOTOMARATON_ID,
        userId: plan.userId,
        classId: fmClassByName.get(plan.className)!.id,
        divisionId: fmDivisionByName.get(plan.division)!.id,
        ...splitName(plan.name),
        email: plan.email,
        guestTokenHash: await hashToken(plan.guestToken),
        reference: plan.reference,
        source: "self" as const,
        registeredAt: plan.joinedAt,
        termsAcceptedAt: plan.joinedAt,
        createdAt: plan.joinedAt,
        updatedAt: plan.joinedAt,
      })),
    ),
  )
  .returning();

let fmUploadedCount = 0;

await runWithConcurrency(fmParticipants, 4, async (participant, pIndex) => {
  const plan = fmPlans[pIndex]!;

  if (plan.uploadCount === 0) {
    return;
  }

  const camera = cameraFor(plan.division, pIndex + 2);

  const items = fmTopics.slice(0, plan.uploadCount).map((topic, tIndex) => {
    const asset = assets[(pIndex * 3 + tIndex * 2 + 7) % assets.length]!;
    const takenAt = new Date(fmOpensAt.getTime() + (tIndex * 26 + 8 + pIndex) * MINUTE);

    return {
      topicId: topic.id,
      takenAt,
      bytes: prepareSeedJpeg(asset.bytes, {
        seedKey: `fm:${participant.reference}:t${topic.position}:${asset.name}`,
        exif: { camera, takenAt },
      }),
    };
  });

  const committed = await uploadParticipantPhotos({
    apiUrl: API_URL,
    participantId: participant.id,
    guestToken: plan.guestToken,
    items: items.map(({ topicId, bytes }) => ({ topicId, bytes })),
  });

  fmUploadedCount += committed.length;

  for (const row of committed) {
    const match = items.find((item) => item.topicId === row.topic_id);

    if (match) {
      const submittedAt = new Date(match.takenAt.getTime() + 4 * MINUTE);
      await db
        .update(model.submissions)
        .set({ createdAt: submittedAt, updatedAt: submittedAt })
        .where(eq(model.submissions.id, row.submission_id));
    }
  }
});

await db
  .update(model.participants)
  .set({ guestTokenHash: null })
  .where(eq(model.participants.id, fmParticipants[fmParticipants.length - 1]!.id));

await recordProgress(FOTOMARATON_ID);

await pool.end();

const summary = [
  "",
  `✓ Seeded Södermalms Fotoklubb for ${owner.email}`,
  `  1. Höstsalong 2026 (closed, judging): ${hsParticipants.length} participants, ${hsUploadedCount} uploaded photos`,
  `  2. By Camera – Gatuljus (live room): ${bcParticipants.length} participants, ${bcUploadedCount} uploaded photos`,
  `  3. Fotomaraton 2026 (live marathon): ${fmParticipants.length} participants, ${fmUploadedCount} uploaded photos`,
  "",
  "Dashboard:",
  `  Organization: ${WEBSITE_URL}/dashboard/${ORGANIZATION_ID}`,
  `  Höstsalong judging: ${WEBSITE_URL}/dashboard/${ORGANIZATION_ID}/events/${HOSTSALONG_ID}/judging`,
  `  By Camera overview: ${WEBSITE_URL}/dashboard/${ORGANIZATION_ID}/events/${BY_CAMERA_ID}`,
  `  Fotomaraton overview: ${WEBSITE_URL}/dashboard/${ORGANIZATION_ID}/events/${FOTOMARATON_ID}`,
  "",
  `Participant & Portal views (signed in as ${owner.email}):`,
  `  Höstsalong portal: ${WEBSITE_URL}/portal/hostsalong-2026`,
  `  Höstsalong peer vote: ${WEBSITE_URL}/e/hostsalong-2026/vote/${hsPeerRound!.id}`,
  `  By Camera peer vote: ${WEBSITE_URL}/e/by-camera-gatuljus/vote/${bcPeerRound!.id}`,
  `  Fotomaraton live upload: ${WEBSITE_URL}/e/fotomaraton-2026/live`,
  `  Fotomaraton portal: ${WEBSITE_URL}/portal/fotomaraton-2026`,
  "",
  "Juror links (Höstsalong 2026):",
  ...jurorLinks.map((link) => `  ${link.juror}: ${link.url}`),
];

console.log(summary.join("\n"));
