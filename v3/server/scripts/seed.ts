import { randomBytes } from "node:crypto";
import { and, eq, inArray, ne } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Pool } from "pg";
import { JUROR_TOKEN_PREFIX } from "../src/auth/BallotSession.ts";
import { hashToken, newToken } from "../src/auth/tokens.ts";
import { slugOf } from "../src/competitions/schemas.ts";
import { Db } from "../src/db/Db.ts";
import type { DivisionIcon } from "../src/divisions/schemas.ts";
import * as model from "../src/db/model.ts";
import { splitName } from "../src/participants/name.ts";
import { ProgressService } from "../src/participants/ProgressService.ts";

const LOCAL_DATABASE_URL = "postgres://postgres:postgres@localhost:5433/blikka";
const WEBSITE_URL = "http://localhost:5173";
const ORGANIZATION_ID = "5eed0000-0000-7000-8000-000000000001";

const ownerEmail = process.argv[2]?.toLowerCase();

if (!ownerEmail || !ownerEmail.includes("@")) {
  console.error("usage: bun run db:seed <your-email>   (the account that will own the organization)");
  process.exit(1);
}

let state = 20240601;

const random = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const between = (min: number, max: number) => min + random() * (max - min);

const shuffled = <T>(items: ReadonlyArray<T>) =>
  items
    .map((item) => ({ item, key: random() }))
    .sort((a, b) => a.key - b.key)
    .map(({ item }) => item);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const now = new Date();
const thisHour = Math.floor(now.getTime() / HOUR) * HOUR;

const year = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
const at = (iso: string) => new Date(iso);

const FIRST_NAMES = [
  "Anna",
  "Erik",
  "Maja",
  "Lars",
  "Sara",
  "Johan",
  "Elin",
  "Oskar",
  "Linnea",
  "Karl",
  "Ida",
  "Gustav",
  "Klara",
  "Axel",
  "Moa",
  "Viktor",
  "Frida",
  "Nils",
  "Hanna",
  "Filip",
  "Wilma",
  "Emil",
  "Alva",
  "Hugo",
  "Saga",
  "Leo",
  "Tove",
  "Anton",
  "Ebba",
  "Isak",
  "Amir",
  "Leila",
  "Yusuf",
  "Sofia",
  "Mateo",
  "Aino",
  "Mikko",
  "Priya",
  "Jonas",
  "Astrid",
  "Kenji",
  "Noor",
  "Lucas",
  "Greta",
  "Ali",
  "Fatima",
  "Tomas",
  "Vera",
];

const LAST_NAMES = [
  "Andersson",
  "Johansson",
  "Karlsson",
  "Nilsson",
  "Eriksson",
  "Larsson",
  "Olsson",
  "Persson",
  "Svensson",
  "Gustafsson",
  "Pettersson",
  "Jonsson",
  "Lindberg",
  "Lindqvist",
  "Berg",
  "Holm",
  "Ek",
  "Sjöberg",
  "Wallin",
  "Engström",
  "Lund",
  "Björk",
  "Hassan",
  "Ahmed",
  "Novak",
  "Korhonen",
  "Virtanen",
  "Rossi",
  "García",
  "Kowalski",
  "Nguyen",
  "Tanaka",
  "Öberg",
  "Åström",
  "Falk",
  "Nyström",
  "Strand",
  "Blom",
];

const TOPIC_NAMES = [
  "Morgonljus",
  "Spegling",
  "Rött",
  "Något som väntar",
  "Linjer",
  "Skuggor",
  "Hemma",
  "I rörelse",
  "Kontrast",
  "Ovanifrån",
  "Det lilla",
  "Vatten",
  "Tre av något",
  "Främling",
  "Gammalt och nytt",
  "Grönt",
  "Symmetri",
  "Bakom glas",
  "Händer",
  "Mönster",
  "Utsikt",
  "Tystnad",
  "Kaos",
  "Fönster",
  "Mat",
  "Trappor",
  "Siffror",
  "Natt",
  "Cirklar",
  "Ensam",
  "Gult",
  "Kvarglömt",
  "Rytm",
  "Hörn",
  "Stad",
  "Djur",
  "Värme",
  "Ingång",
  "Över axeln",
  "Slutet",
];

const DOMAINS = ["example.com", "example.org", "example.net"];

const emailOf = (name: string, domain: string) => `${slugOf(name).replace(/-/g, ".")}@${domain}`;

type Person = { name: string; email: string; hasAccount: boolean };

const people: Array<Person> = shuffled(FIRST_NAMES.flatMap((first) => LAST_NAMES.map((last) => `${first} ${last}`)))
  .slice(0, 900)
  .map((name) => ({
    name,
    email: emailOf(name, DOMAINS[Math.floor(random() * DOMAINS.length)]!),
    hasAccount: random() < 0.2,
  }));

const accountPeople = people.filter((person) => person.hasAccount);

const pickPeople = (count: number) => {
  const picked = new Set<number>();

  while (picked.size < count) {
    picked.add(Math.floor(people.length * random() ** 1.8));
  }

  return [...picked].map((index) => people[index]!);
};

type Juror = { name: string; progress: number; revoked?: boolean };

type RoundSeed = {
  name: string;
  voters: "jury" | "participants";
  rules:
    | { method: "rating"; scale: 5 | 10; favorite?: boolean }
    | { method: "pick"; maxVotes: number; favorite: boolean };
  topic?: number;
  class?: string;
  division?: string;
  source?: { round: string; top: number };
  state: "draft" | "open" | "closed";
  jurors?: ReadonlyArray<Juror>;
  turnout?: number;
  tie?: boolean;
};

type CompetitionSeed = {
  name: string;
  description: string;
  timeZone?: string;
  createdAt: Date;
  publishedAt: Date | null;
  opensAt: Date | null;
  closesAt: Date | null;
  deletedAt?: Date;
  topics: number;
  participants: number;
  sequence?: { minutesPerTopic?: number };
  topicsEvery?: number;
  reference?: { prefix: string; digits: 3 | 4 | 5; typed?: boolean };
  classes?: ReadonlyArray<{ name: string; description: string; first: number; count: number; share: number }>;
  divisions?: ReadonlyArray<{ name: string; icon: DivisionIcon; share: number }>;
  addedInAdvance?: number;
  removed?: number;
  ownerRegisters?: boolean;
  rounds?: ReadonlyArray<RoundSeed>;
};

const JURY: ReadonlyArray<Juror> = [
  { name: "Ingrid Wahl", progress: 1 },
  { name: "Samir Aziz", progress: 1 },
  { name: "Petra Lund", progress: 1 },
];

const CAMERA_OR_PHONE = [
  { name: "Kamera", icon: "camera" as const, share: 0.7 },
  { name: "Mobil", icon: "smartphone" as const, share: 0.3 },
];

const MARATHON_CLASSES = [
  { name: "Maraton", description: "Alla tolv ämnen, från tio till tio.", first: 1, count: 12, share: 0.6 },
  { name: "Halvmaraton", description: "De sex första ämnena.", first: 1, count: 6, share: 0.4 },
];

const NOTES = [
  "Fint ljus, men horisonten lutar.",
  "Starkast i klassen.",
  "Tolkar ämnet oväntat, och det fungerar.",
  "Lite oskarp i förgrunden.",
  "Ren komposition.",
  "Saknar en tydlig huvudperson.",
  "Hade vunnit på en tajtare beskärning.",
];

const competitionSeeds: Array<CompetitionSeed> = [
  {
    name: `Fotomaraton ${year - 2}`,
    description: "Åtta ämnen, åtta timmar. Ämnena låses upp ett i taget.",
    createdAt: at(`${year - 2}-03-02T09:00:00+01:00`),
    publishedAt: at(`${year - 2}-04-10T12:00:00+02:00`),
    opensAt: at(`${year - 2}-06-08T10:00:00+02:00`),
    closesAt: at(`${year - 2}-06-08T18:00:00+02:00`),
    topics: 8,
    participants: 118,
    sequence: {},
    reference: { prefix: "FM", digits: 3 },
    divisions: CAMERA_OR_PHONE,
    removed: 3,
    rounds: [
      {
        name: "Juryns urval – Kamera",
        voters: "jury",
        rules: { method: "pick", maxVotes: 12, favorite: true },
        division: "Kamera",
        state: "closed",
        jurors: JURY,
      },
      {
        name: "Juryns urval – Mobil",
        voters: "jury",
        rules: { method: "pick", maxVotes: 6, favorite: true },
        division: "Mobil",
        state: "closed",
        jurors: JURY,
      },
      {
        name: "Final – Kamera",
        voters: "jury",
        rules: { method: "rating", scale: 10 },
        source: { round: "Juryns urval – Kamera", top: 10 },
        state: "closed",
        jurors: JURY,
      },
    ],
  },
  {
    name: "Testtävling",
    description: "",
    createdAt: at(`${year - 2}-03-01T20:00:00+01:00`),
    publishedAt: null,
    opensAt: null,
    closesAt: null,
    deletedAt: at(`${year - 2}-03-02T08:30:00+01:00`),
    topics: 2,
    participants: 0,
  },
  {
    name: `Höstljus ${year - 2}`,
    description: "En helg i oktober. Ett nytt ämne var sjätte timme, om ljuset när dagarna blir kortare.",
    createdAt: at(`${year - 2}-08-20T18:00:00+02:00`),
    publishedAt: at(`${year - 2}-09-01T08:00:00+02:00`),
    opensAt: at(`${year - 2}-10-12T08:00:00+02:00`),
    closesAt: at(`${year - 2}-10-13T20:00:00+02:00`),
    topics: 5,
    participants: 64,
    topicsEvery: 6 * HOUR,
    rounds: [
      {
        name: "Juryns betyg",
        voters: "jury",
        rules: { method: "rating", scale: 5 },
        state: "closed",
        jurors: [JURY[0]!, JURY[2]!],
      },
    ],
  },
  {
    name: `Vinterstaden ${year - 1}`,
    description: "En vecka, tre ämnen, så mycket snö som vädret ger.",
    createdAt: at(`${year - 1}-01-10T19:00:00+01:00`),
    publishedAt: at(`${year - 1}-01-20T12:00:00+01:00`),
    opensAt: at(`${year - 1}-02-10T00:00:00+01:00`),
    closesAt: at(`${year - 1}-02-17T00:00:00+01:00`),
    topics: 3,
    participants: 47,
    rounds: [
      {
        name: "Publikens val",
        voters: "participants",
        rules: { method: "pick", maxVotes: 3, favorite: false },
        state: "closed",
        turnout: 0.6,
      },
    ],
  },
  {
    name: `Lissabon fotovandring ${year - 1}`,
    description: "Klubbresan. Fem ämnen längs vägen från Alfama till Belém, två timmar per ämne.",
    timeZone: "Europe/Lisbon",
    createdAt: at(`${year - 1}-02-25T20:00:00+01:00`),
    publishedAt: at(`${year - 1}-03-05T12:00:00+01:00`),
    opensAt: at(`${year - 1}-04-19T09:00:00+01:00`),
    closesAt: at(`${year - 1}-04-19T19:00:00+01:00`),
    topics: 5,
    participants: 26,
    sequence: { minutesPerTopic: 120 },
    rounds: [
      {
        name: "Resans bild",
        voters: "participants",
        rules: { method: "pick", maxVotes: 1, favorite: false },
        state: "closed",
        turnout: 0.85,
      },
    ],
  },
  {
    name: `Fotomaraton ${year - 1}`,
    description: "Tolv ämnen mellan tio och tio. Samling vid Medborgarplatsen.",
    createdAt: at(`${year - 1}-03-01T10:00:00+01:00`),
    publishedAt: at(`${year - 1}-04-01T12:00:00+02:00`),
    opensAt: at(`${year - 1}-06-07T10:00:00+02:00`),
    closesAt: at(`${year - 1}-06-07T22:00:00+02:00`),
    topics: 12,
    participants: 212,
    reference: { prefix: "FM", digits: 4, typed: true },
    classes: MARATHON_CLASSES,
    divisions: CAMERA_OR_PHONE,
    addedInAdvance: 9,
    removed: 5,
    rounds: [
      {
        name: "Förhandsurval – Maraton",
        voters: "jury",
        rules: { method: "pick", maxVotes: 20, favorite: false },
        class: "Maraton",
        state: "closed",
        jurors: [...JURY, { name: "Jonas Ek", progress: 0, revoked: true }],
      },
      {
        name: "Förhandsurval – Halvmaraton",
        voters: "jury",
        rules: { method: "pick", maxVotes: 10, favorite: false },
        class: "Halvmaraton",
        state: "closed",
        jurors: JURY,
      },
      {
        name: "Final – Maraton",
        voters: "jury",
        rules: { method: "rating", scale: 10 },
        source: { round: "Förhandsurval – Maraton", top: 15 },
        state: "closed",
        jurors: JURY,
      },
      {
        name: "Publikens val",
        voters: "participants",
        rules: { method: "pick", maxVotes: 3, favorite: false },
        topic: 1,
        state: "closed",
        turnout: 0.5,
      },
    ],
  },
  {
    name: `24 timmar ${year - 1}`,
    description: "Ett ämne i timmen, ett dygn i sträck. Eller åtta timmar, om du hellre sover.",
    createdAt: at(`${year - 1}-08-01T12:00:00+02:00`),
    publishedAt: at(`${year - 1}-08-15T12:00:00+02:00`),
    opensAt: at(`${year - 1}-09-13T12:00:00+02:00`),
    closesAt: at(`${year - 1}-09-14T12:00:00+02:00`),
    topics: 24,
    participants: 83,
    sequence: { minutesPerTopic: 60 },
    reference: { prefix: "DYGN", digits: 3 },
    classes: [
      { name: "24 timmar", description: "Alla 24 ämnen, ett i timmen.", first: 1, count: 24, share: 0.55 },
      { name: "8 timmar", description: "De åtta första ämnena.", first: 1, count: 8, share: 0.45 },
    ],
    rounds: [
      {
        name: "Juryns urval – 24 timmar",
        voters: "jury",
        rules: { method: "pick", maxVotes: 24, favorite: true },
        class: "24 timmar",
        state: "closed",
        jurors: JURY,
      },
      {
        name: "Juryns urval – 8 timmar",
        voters: "jury",
        rules: { method: "pick", maxVotes: 8, favorite: true },
        class: "8 timmar",
        state: "closed",
        jurors: [JURY[1]!, JURY[2]!],
      },
    ],
  },
  {
    name: `Medlemsutställning ${year}`,
    description: "Lämna in två bilder till vårens utställning. Tre veckor på dig.",
    createdAt: at(`${year}-02-01T18:00:00+01:00`),
    publishedAt: at(`${year}-02-20T12:00:00+01:00`),
    opensAt: at(`${year}-03-01T00:00:00+01:00`),
    closesAt: at(`${year}-03-22T00:00:00+01:00`),
    topics: 2,
    participants: 41,
    rounds: [
      {
        name: "Juryns betyg",
        voters: "jury",
        rules: { method: "rating", scale: 5 },
        state: "closed",
        jurors: JURY,
      },
      {
        name: "Publikens val",
        voters: "participants",
        rules: { method: "pick", maxVotes: 1, favorite: false },
        topic: 1,
        state: "closed",
        tie: true,
      },
    ],
  },
  {
    name: `Fotomaraton ${year}`,
    description: "Tolv ämnen mellan tio och tio. Det största vi gjort.",
    createdAt: at(`${year}-02-15T10:00:00+01:00`),
    publishedAt: at(`${year}-03-20T12:00:00+01:00`),
    opensAt: at(`${year}-06-13T10:00:00+02:00`),
    closesAt: at(`${year}-06-13T22:00:00+02:00`),
    topics: 12,
    participants: 338,
    reference: { prefix: "FM", digits: 4, typed: true },
    classes: MARATHON_CLASSES,
    divisions: CAMERA_OR_PHONE,
    addedInAdvance: 14,
    removed: 4,
    ownerRegisters: true,
    rounds: [
      {
        name: "Förhandsurval",
        voters: "jury",
        rules: { method: "pick", maxVotes: 25, favorite: false },
        class: "Maraton",
        state: "closed",
        jurors: JURY,
      },
      {
        name: "Final",
        voters: "jury",
        rules: { method: "rating", scale: 10 },
        source: { round: "Förhandsurval", top: 15 },
        state: "open",
        jurors: [
          { name: "Ingrid Wahl", progress: 1 },
          { name: "Samir Aziz", progress: 0.5 },
          { name: "Petra Lund", progress: 0 },
        ],
      },
      {
        name: "Juryns urval",
        voters: "jury",
        rules: { method: "pick", maxVotes: 10, favorite: true },
        topic: 1,
        state: "open",
        jurors: [
          { name: "Ingrid Wahl", progress: 1 },
          { name: "Samir Aziz", progress: 0.4 },
          { name: "Petra Lund", progress: 0 },
        ],
      },
      {
        name: "Publikens val",
        voters: "participants",
        rules: { method: "pick", maxVotes: 3, favorite: false },
        topic: 2,
        state: "open",
        turnout: 0.4,
      },
      {
        name: "Mobilklassen",
        voters: "jury",
        rules: { method: "rating", scale: 10 },
        topic: 3,
        division: "Mobil",
        state: "draft",
        jurors: [{ name: "Ingrid Wahl", progress: 0 }],
      },
    ],
  },
  {
    name: "Stadsjakten",
    description: "Åtta ämnen i dag, en timme per ämne. Lämna in innan stängning.",
    createdAt: new Date(thisHour - 30 * DAY),
    publishedAt: new Date(thisHour - 21 * DAY),
    opensAt: new Date(thisHour - 3 * HOUR),
    closesAt: new Date(thisHour + 5 * HOUR),
    topics: 8,
    participants: 154,
    sequence: { minutesPerTopic: 60 },
    reference: { prefix: "SJ", digits: 3 },
    divisions: [
      { name: "Vuxen", icon: "user" as const, share: 0.8 },
      { name: "Ungdom", icon: "sparkles" as const, share: 0.2 },
    ],
    removed: 2,
    rounds: [
      {
        name: "Kvällens jury",
        voters: "jury",
        rules: { method: "rating", scale: 5 },
        state: "draft",
        jurors: [
          { name: "Ingrid Wahl", progress: 0 },
          { name: "Samir Aziz", progress: 0 },
        ],
      },
    ],
  },
  {
    name: "Veckans utmaning",
    description: "Fyra ämnen på en vecka, ett nytt varannan dag.",
    createdAt: new Date(thisHour - 10 * DAY),
    publishedAt: new Date(thisHour - 8 * DAY),
    opensAt: new Date(thisHour - 4 * DAY),
    closesAt: new Date(thisHour + 3 * DAY),
    topics: 4,
    participants: 57,
    topicsEvery: 2 * DAY,
    ownerRegisters: true,
    rounds: [
      {
        name: "Publikens val",
        voters: "participants",
        rules: { method: "pick", maxVotes: 1, favorite: false },
        state: "draft",
      },
    ],
  },
  {
    name: "Nattvandring",
    description: "En kväll med stativ. Vi ses vid Slussen, ditt nummer får du i mejlet.",
    createdAt: new Date(thisHour - 12 * DAY),
    publishedAt: new Date(thisHour - 5 * DAY),
    opensAt: new Date(thisHour + 18 * DAY),
    closesAt: new Date(thisHour + 18 * DAY + 5 * HOUR),
    topics: 6,
    participants: 23,
    reference: { prefix: "NV", digits: 3, typed: true },
    addedInAdvance: 9,
  },
  {
    name: `Fotomaraton ${year + 1}`,
    description: "",
    createdAt: new Date(thisHour - 2 * DAY),
    publishedAt: null,
    opensAt: at(`${year + 1}-06-12T10:00:00+02:00`),
    closesAt: at(`${year + 1}-06-12T22:00:00+02:00`),
    topics: 12,
    participants: 0,
    reference: { prefix: "FM", digits: 4, typed: true },
    classes: MARATHON_CLASSES,
    divisions: CAMERA_OR_PHONE,
  },
  {
    name: "Porträttkväll",
    description: "",
    createdAt: new Date(thisHour - 6 * HOUR),
    publishedAt: null,
    opensAt: null,
    closesAt: null,
    topics: 0,
    participants: 0,
  },
];

const pickByShare = <T extends { share: number }>(items: ReadonlyArray<T>) => {
  let roll = random();

  return items.find((item) => (roll -= item.share) < 0) ?? items.at(-1);
};

const submissionTimes = (
  topicCount: number,
  opensAt: Date | null,
  closesAt: Date | null,
  minutesPerTopic: number | undefined,
) => {
  if (!opensAt || opensAt > now || topicCount === 0) {
    return [];
  }

  const end = Math.min(closesAt?.getTime() ?? now.getTime(), now.getTime());
  const live = end === now.getTime();
  const roll = random();
  let count = topicCount;

  if (roll < (live ? 0.12 : 0.07)) {
    count = 0;
  } else if (live) {
    const elapsed = (now.getTime() - opensAt.getTime()) / ((closesAt?.getTime() ?? end) - opensAt.getTime());
    count = Math.min(topicCount, Math.floor(topicCount * elapsed * between(0.5, 1.8)));
  } else if (roll < 0.25) {
    count = 1 + Math.floor(random() * (topicCount - 1));
  }

  const start = opensAt.getTime() + (end - opensAt.getTime()) * between(0, 0.15);

  const withUpdate = (time: number) => {
    const createdAt = new Date(time);
    const updatedAt = random() < 0.12 ? new Date(Math.min(time + between(2, 40) * MINUTE, end)) : createdAt;

    return { createdAt, updatedAt };
  };

  if (minutesPerTopic) {
    let time = start;

    return Array.from({ length: count }, () => (time += between(0.3, 0.95) * minutesPerTopic * MINUTE))
      .filter((time) => time <= end)
      .map(withUpdate);
  }

  const span = (end - start) * (live ? 1 : between(0.6, 0.98));
  const gaps = Array.from({ length: count + 1 }, () => between(0.5, 1.5));
  const total = gaps.reduce((sum, gap) => sum + gap, 0);
  let time = start;

  return gaps.slice(0, count).map((gap) => withUpdate((time += (span * gap) / total)));
};

const admins: Array<{ name: string; email: string; joined: Date; left?: Date }> = [
  { name: "Ebba Lindqvist", email: "ebba.lindqvist@example.org", joined: at(`${year - 2}-02-20T10:00:00+01:00`) },
  { name: "Omar Haddad", email: "omar.haddad@example.com", joined: at(`${year - 1}-01-08T18:00:00+01:00`) },
  {
    name: "Johanna Berg",
    email: "johanna.berg@example.net",
    joined: at(`${year - 2}-05-01T12:00:00+02:00`),
    left: at(`${year - 1}-11-03T09:00:00+01:00`),
  },
  { name: "Mikael Strand", email: "mikael.strand@example.com", joined: new Date(thisHour - 9 * DAY) },
];

const pool = new Pool({ connectionString: LOCAL_DATABASE_URL, max: 1 });
const db = drizzle({ client: pool });

const result = await db.transaction(async (tx) => {
  const competitionIds = tx
    .select({ id: model.competitions.id })
    .from(model.competitions)
    .where(eq(model.competitions.organizationId, ORGANIZATION_ID));

  const participantIds = tx
    .select({ id: model.participants.id })
    .from(model.participants)
    .where(inArray(model.participants.competitionId, competitionIds));

  const [owner] = await tx
    .insert(model.user)
    .values({ name: ownerEmail.split("@")[0]!, email: ownerEmail, emailVerified: true })
    .onConflictDoUpdate({ target: model.user.email, set: { emailVerified: true } })
    .returning();

  const roundIds = tx
    .select({ id: model.rounds.id })
    .from(model.rounds)
    .where(inArray(model.rounds.competitionId, competitionIds));

  const ballotIds = tx
    .select({ id: model.ballots.id })
    .from(model.ballots)
    .where(inArray(model.ballots.roundId, roundIds));

  await tx.delete(model.ballotStars).where(inArray(model.ballotStars.ballotId, ballotIds));
  await tx.delete(model.votes).where(inArray(model.votes.ballotId, ballotIds));
  await tx.delete(model.ballots).where(inArray(model.ballots.roundId, roundIds));
  await tx.delete(model.roundJurors).where(inArray(model.roundJurors.roundId, roundIds));
  await tx.delete(model.roundEntries).where(inArray(model.roundEntries.roundId, roundIds));
  await tx.delete(model.jurors).where(inArray(model.jurors.competitionId, competitionIds));
  await tx.delete(model.rounds).where(inArray(model.rounds.competitionId, competitionIds));
  await tx.delete(model.submissions).where(inArray(model.submissions.participantId, participantIds));
  await tx.delete(model.participants).where(inArray(model.participants.competitionId, competitionIds));
  await tx.delete(model.classes).where(inArray(model.classes.competitionId, competitionIds));
  await tx.delete(model.divisions).where(inArray(model.divisions.competitionId, competitionIds));
  await tx.delete(model.topics).where(inArray(model.topics.competitionId, competitionIds));
  await tx.delete(model.competitions).where(eq(model.competitions.organizationId, ORGANIZATION_ID));
  await tx
    .delete(model.organizationInvitations)
    .where(eq(model.organizationInvitations.organizationId, ORGANIZATION_ID));
  await tx.delete(model.organizationMembers).where(eq(model.organizationMembers.organizationId, ORGANIZATION_ID));
  await tx.delete(model.organizations).where(eq(model.organizations.id, ORGANIZATION_ID));

  const seededEmails = [...accountPeople.map((person) => person.email), ...admins.map((admin) => admin.email)];

  await tx.delete(model.user).where(and(inArray(model.user.email, seededEmails), ne(model.user.id, owner!.id)));

  const founded = at(`${year - 2}-02-14T19:00:00+01:00`);

  await tx.insert(model.organizations).values({
    id: ORGANIZATION_ID,
    slug: "sodermalms-fotoklubb",
    name: "Södermalms Fotoklubb",
    createdAt: founded,
    updatedAt: founded,
  });
  await tx
    .insert(model.organizationMembers)
    .values({ organizationId: ORGANIZATION_ID, userId: owner!.id, role: "owner", createdAt: founded });

  for (const admin of admins) {
    const [user] = await tx
      .insert(model.user)
      .values({
        name: admin.name,
        email: admin.email,
        emailVerified: true,
        createdAt: admin.joined,
        updatedAt: admin.joined,
      })
      .returning();

    await tx.insert(model.organizationMembers).values({
      organizationId: ORGANIZATION_ID,
      userId: user!.id,
      role: "admin",
      createdAt: admin.joined,
      deletedAt: admin.left ?? null,
    });
    await tx.insert(model.organizationInvitations).values({
      organizationId: ORGANIZATION_ID,
      email: admin.email,
      invitedBy: owner!.id,
      createdAt: new Date(admin.joined.getTime() - DAY),
      expiresAt: new Date(admin.joined.getTime() + 6 * DAY),
      acceptedAt: admin.joined,
    });
  }

  await tx.insert(model.organizationInvitations).values([
    {
      organizationId: ORGANIZATION_ID,
      email: "karin.sjoberg@example.com",
      invitedBy: owner!.id,
      createdAt: new Date(thisHour - 2 * DAY),
      expiresAt: new Date(thisHour + 5 * DAY),
    },
    {
      organizationId: ORGANIZATION_ID,
      email: "per.nystrom@example.org",
      invitedBy: owner!.id,
      createdAt: new Date(thisHour - 40 * DAY),
      expiresAt: new Date(thisHour - 33 * DAY),
    },
    {
      organizationId: ORGANIZATION_ID,
      email: "fel.adress@example.net",
      invitedBy: owner!.id,
      createdAt: new Date(thisHour - 15 * DAY),
      expiresAt: new Date(thisHour - 8 * DAY),
      revokedAt: new Date(thisHour - 15 * DAY + 10 * MINUTE),
    },
  ]);

  const userIdByEmail = new Map<string, string>();

  const accountRows = await tx
    .insert(model.user)
    .values(
      accountPeople.map((person) => {
        const createdAt = new Date(founded.getTime() + between(0, 400) * DAY);

        return { name: person.name, email: person.email, emailVerified: true, createdAt, updatedAt: createdAt };
      }),
    )
    .returning({ id: model.user.id, email: model.user.email });

  for (const row of accountRows) {
    userIdByEmail.set(row.email, row.id);
  }

  let participantTotal = 0;
  let submissionTotal = 0;
  let roundTotal = 0;
  const jurorLinks: Array<string> = [];

  for (const seed of competitionSeeds) {
    const updatedAt = seed.publishedAt ?? seed.createdAt;

    const [competition] = await tx
      .insert(model.competitions)
      .values({
        organizationId: ORGANIZATION_ID,
        slug: slugOf(seed.name),
        name: seed.name,
        description: seed.description,
        timeZone: seed.timeZone ?? "Europe/Stockholm",
        publishedAt: seed.publishedAt,
        opensAt: seed.opensAt,
        closesAt: seed.closesAt,
        topicsInSequence: Boolean(seed.sequence),
        minutesPerTopic: seed.sequence?.minutesPerTopic ?? null,
        referencePrefix: seed.reference?.prefix ?? null,
        referenceDigits: seed.reference?.digits ?? null,
        referenceMode: seed.reference?.typed ? "typed" : "assigned",
        createdAt: seed.createdAt,
        updatedAt,
        deletedAt: seed.deletedAt ?? null,
      })
      .returning();

    if (seed.topics === 0) {
      continue;
    }

    const topics = await tx
      .insert(model.topics)
      .values(
        shuffled(TOPIC_NAMES)
          .slice(0, seed.topics)
          .map((name, index) => ({
            competitionId: competition!.id,
            name,
            position: index + 1,
            opensAt:
              seed.topicsEvery && seed.opensAt ? new Date(seed.opensAt.getTime() + index * seed.topicsEvery) : null,
            createdAt: seed.createdAt,
            updatedAt,
          })),
      )
      .returning();

    const classes = seed.classes
      ? (
          await tx
            .insert(model.classes)
            .values(
              seed.classes.map((entry) => ({
                competitionId: competition!.id,
                name: entry.name,
                description: entry.description,
                firstPosition: entry.first,
                topicCount: entry.count,
                createdAt: seed.createdAt,
                updatedAt,
              })),
            )
            .returning()
        ).map((row, index) => ({ ...row, share: seed.classes![index]!.share }))
      : [];

    const divisions = seed.divisions
      ? (
          await tx
            .insert(model.divisions)
            .values(
              seed.divisions.map((entry) => ({
                competitionId: competition!.id,
                name: entry.name,
                icon: entry.icon,
                createdAt: seed.createdAt,
                updatedAt,
              })),
            )
            .returning()
        ).map((row, index) => ({ ...row, share: seed.divisions![index]!.share }))
      : [];

    if (seed.participants === 0) {
      continue;
    }

    const end = Math.min(seed.closesAt?.getTime() ?? now.getTime(), now.getTime());

    const rangeOf = (entry: (typeof classes)[number] | undefined) =>
      entry ? topics.slice(entry.firstPosition - 1, entry.firstPosition - 1 + entry.topicCount) : topics;

    // A topic on a schedule takes no submission before it opens, so an earlier time moves past its opening.
    const place = (range: typeof topics, times: ReadonlyArray<{ createdAt: Date; updatedAt: Date }>) =>
      times.flatMap((time, index) => {
        const topic = range[index]!;
        const early = topic.opensAt ? topic.opensAt.getTime() - time.createdAt.getTime() : 0;
        const shift = early > 0 ? early + between(5, 90) * MINUTE : 0;
        const updatedAt = new Date(time.updatedAt.getTime() + shift);

        return updatedAt.getTime() > end
          ? []
          : [{ topicId: topic.id, createdAt: new Date(time.createdAt.getTime() + shift), updatedAt }];
      });

    const addedInAdvance = seed.addedInAdvance ?? 0;

    const registrations = pickPeople(seed.participants + addedInAdvance + (seed.removed ?? 0)).map((person, index) => {
      const status =
        index < seed.participants ? "registered" : index < seed.participants + addedInAdvance ? "added" : "removed";

      const entry = pickByShare(classes);
      const range = rangeOf(entry);

      const times =
        status === "registered"
          ? place(range, submissionTimes(range.length, seed.opensAt, seed.closesAt, seed.sequence?.minutesPerTopic))
          : [];

      const opensAt = seed.opensAt ?? now;

      const signedUp =
        random() < 0.6 ? opensAt.getTime() - between(1, 21) * DAY : opensAt.getTime() + between(0, 1) * HOUR;

      const latest = Math.min(times[0]?.createdAt.getTime() ?? Infinity, now.getTime()) - MINUTE;

      const createdAt =
        status === "added"
          ? new Date(Math.min(seed.publishedAt!.getTime() + between(1, 14) * DAY, now.getTime() - HOUR))
          : new Date(Math.max(Math.min(signedUp, latest), seed.publishedAt!.getTime()));

      const userId = status === "added" ? null : (userIdByEmail.get(person.email) ?? null);

      return {
        row: {
          competitionId: competition!.id,
          userId,
          classId: entry?.id ?? null,
          divisionId: pickByShare(divisions)?.id ?? null,
          ...splitName(person.name),
          email: person.email,
          guestTokenHash: userId || status === "added" ? null : randomBytes(32).toString("hex"),
          source: status === "added" ? ("organizer" as const) : ("self" as const),
          createdAt,
          updatedAt: createdAt,
          registeredAt: status === "added" ? null : createdAt,
          deletedAt:
            status === "removed"
              ? new Date(Math.min(createdAt.getTime() + between(1, 30) * HOUR, now.getTime()))
              : null,
        },
        times,
      };
    });

    if (seed.ownerRegisters && seed.opensAt && seed.opensAt < now) {
      const opened = seed.opensAt.getTime();
      const range = rangeOf(classes[0]);

      registrations.push({
        row: {
          competitionId: competition!.id,
          userId: owner!.id,
          classId: classes[0]?.id ?? null,
          divisionId: divisions[0]?.id ?? null,
          ...splitName(owner!.name),
          email: ownerEmail,
          guestTokenHash: null,
          source: "self" as const,
          createdAt: seed.publishedAt!,
          updatedAt: seed.publishedAt!,
          registeredAt: seed.publishedAt!,
          deletedAt: null,
        },
        times: place(
          range,
          range.map((_, index) => {
            const createdAt = new Date(opened + (index + 1) * 10 * MINUTE);

            return { createdAt, updatedAt: createdAt };
          }),
        ),
      });
    }

    // References count up in the order people registered, as they do when registering for real.
    const inOrder = registrations.toSorted((a, b) => a.row.createdAt.getTime() - b.row.createdAt.getTime());

    // Typed numbers were handed out by the organizer, so they leave gaps and don't follow registration order.
    const typed = seed.reference?.typed
      ? shuffled(Array.from({ length: Math.ceil(registrations.length * 1.15) }, (_, index) => index + 1))
      : null;

    const participants = await tx
      .insert(model.participants)
      .values(
        registrations.map((registration, index) => ({
          ...registration.row,
          reference: typed ? typed[index]! : inOrder.indexOf(registration) + 1,
        })),
      )
      .returning({
        id: model.participants.id,
        firstName: model.participants.firstName,
        lastName: model.participants.lastName,
        email: model.participants.email,
        classId: model.participants.classId,
        divisionId: model.participants.divisionId,
        registeredAt: model.participants.registeredAt,
        deletedAt: model.participants.deletedAt,
      });

    const participantIdByEmail = new Map(participants.map((participant) => [participant.email, participant.id]));

    const submissions = registrations.flatMap((registration) =>
      registration.times.map((time) => ({
        participantId: participantIdByEmail.get(registration.row.email)!,
        topicId: time.topicId,
        createdAt: time.createdAt,
        updatedAt: time.updatedAt,
      })),
    );

    const submitted =
      submissions.length > 0
        ? await tx.insert(model.submissions).values(submissions).returning({
            id: model.submissions.id,
            participantId: model.submissions.participantId,
            topicId: model.submissions.topicId,
          })
        : [];

    await Effect.runPromise(
      Effect.flatMap(ProgressService, (progress) => progress.recordProgress(competition!.id)).pipe(
        Effect.provide(ProgressService.layer.pipe(Layer.provide(Db.fromClient(tx)))),
      ),
    );

    participantTotal += participants.length;
    submissionTotal += submissions.length;

    const classOf = new Map(participants.map((participant) => [participant.id, participant.classId]));
    const divisionOf = new Map(participants.map((participant) => [participant.id, participant.divisionId]));
    const canVote = participants.filter((participant) => participant.registeredAt && !participant.deletedAt);
    const seededRounds = new Map<string, { id: string; pool: typeof submitted; scores: Map<string, number> }>();
    let closedRounds = 0;

    let roundPos = 1;

    for (const round of seed.rounds ?? []) {
      const topicId = round.topic ? topics[round.topic - 1]!.id : null;
      const entry = classes.find((row) => row.name === round.class) ?? null;
      const division = divisions.find((row) => row.name === round.division) ?? null;
      const source = round.source ? seededRounds.get(round.source.round)! : null;

      // Closed rounds run a week each after the event, in order, so a final opens after the round it draws from.
      const opensAt =
        round.state === "closed"
          ? new Date(seed.closesAt!.getTime() + (1 + 7 * closedRounds++) * DAY)
          : new Date(thisHour - 2 * DAY);

      const { rules } = round;

      const pool = source
        ? shuffled(source.pool)
            .sort((a, b) => (source.scores.get(b.id) ?? 0) - (source.scores.get(a.id) ?? 0))
            .slice(0, round.source!.top)
        : round.state === "draft"
          ? []
          : submitted.filter(
              (submission) =>
                (!topicId || submission.topicId === topicId) &&
                (!entry || classOf.get(submission.participantId) === entry.id) &&
                (!division || divisionOf.get(submission.participantId) === division.id),
            );

      const shortlistSize = rules.method === "pick" ? rules.maxVotes : 10;

      const ranking: "none" | "favorite" | "ranked" =
        shortlistSize === 1 ? "none" : rules.method === "rating" ? "ranked" : rules.favorite ? "favorite" : "none";

      const scope: "all" | "topic" | "custom" = source ? "custom" : topicId ? "topic" : "all";
      const closedAt = round.state === "closed" ? new Date(opensAt.getTime() + 6 * DAY) : null;

      const [created] = await tx
        .insert(model.rounds)
        .values({
          competitionId: competition!.id,
          name: round.name,
          position: roundPos++,
          voters: round.voters,
          status: round.state,
          target: "photo",
          scope,
          topicId: scope === "topic" ? topicId : null,
          classId: null,
          divisionId: division?.id ?? null,
          sourceRoundId: source?.id ?? null,
          shortlistSize,
          ranking,
          openedAt: round.state === "draft" ? null : opensAt,
          closesAt: closedAt,
          closedAt,
        })
        .returning();

      roundTotal++;

      const entryRows =
        pool.length > 0
          ? await tx
              .insert(model.roundEntries)
              .values(
                shuffled(pool).map((submission, index) => ({
                  roundId: created!.id,
                  participantId: submission.participantId,
                  submissionId: submission.id,
                  entryNumber: index + 1,
                  position: index + 1,
                })),
              )
              .returning({
                id: model.roundEntries.id,
                participantId: model.roundEntries.participantId,
                submissionId: model.roundEntries.submissionId,
              })
          : [];

      const entryBySubmission = new Map(entryRows.map((row) => [row.submissionId!, row]));
      const votes: Array<typeof model.votes.$inferInsert> = [];

      for (const juror of round.jurors ?? []) {
        const email = emailOf(juror.name, "example.org");
        const token = newToken(JUROR_TOKEN_PREFIX);
        const done = juror.progress === 1 && round.state !== "draft";

        const [existingJuror] = await tx
          .select({ id: model.jurors.id })
          .from(model.jurors)
          .where(and(eq(model.jurors.competitionId, competition!.id), eq(model.jurors.email, email)));

        let jurorId = existingJuror?.id;

        if (!jurorId) {
          const [insertedJuror] = await tx
            .insert(model.jurors)
            .values({
              competitionId: competition!.id,
              name: juror.name,
              email,
              tokenHash: juror.revoked ? null : await hashToken(token),
              invitedAt: opensAt,
              lastSeenAt: juror.progress > 0 && !juror.revoked ? new Date(opensAt.getTime() + HOUR) : null,
              revokedAt: juror.revoked ? new Date(opensAt.getTime() + between(1, 12) * HOUR) : null,
            })
            .returning({ id: model.jurors.id });

          jurorId = insertedJuror!.id;

          if (round.state !== "closed" && !juror.revoked) {
            jurorLinks.push(`${seed.name} · ${juror.name}: ${WEBSITE_URL}/judge/${token}`);
          }
        }

        if (!juror.revoked) {
          await tx.insert(model.roundJurors).values({ roundId: created!.id, jurorId }).onConflictDoNothing();

          if (juror.progress > 0 && round.state !== "draft") {
            const [ballot] = await tx
              .insert(model.ballots)
              .values({
                roundId: created!.id,
                jurorId,
                submittedAt: done ? new Date(opensAt.getTime() + between(2, 20) * HOUR) : null,
              })
              .returning();

            shuffled(entryRows)
              .slice(0, Math.round(Math.min(shortlistSize, entryRows.length) * juror.progress))
              .forEach((row, index) =>
                votes.push({
                  ballotId: ballot!.id,
                  entryId: row.id,
                  rank: ranking === "ranked" ? index + 1 : ranking === "favorite" && index === 0 ? 1 : null,
                  note: random() < 0.2 ? NOTES[Math.floor(random() * NOTES.length)]! : null,
                }),
              );
          }
        }
      }

      if (round.voters === "participants" && rules.method === "pick" && entryRows.length > 2) {
        const [first, second, ...rest] = entryRows;
        const leaders = new Set([first!.participantId, second!.participantId]);

        const voting = shuffled(canVote)
          .filter((participant) => participant.email !== ownerEmail && !(round.tie && leaders.has(participant.id)))
          .slice(0, Math.round(canVote.length * (round.turnout ?? 0.9)));

        const seededBallots = await tx
          .insert(model.ballots)
          .values(
            voting.map((participant) => ({
              roundId: created!.id,
              participantId: participant.id,
              submittedAt: random() < 0.8 ? new Date(opensAt.getTime() + between(1, 40) * HOUR) : null,
            })),
          )
          .returning({ id: model.ballots.id, participantId: model.ballots.participantId });

        seededBallots.forEach((ballot, index) => {
          const others = rest.filter((row) => row.participantId !== ballot.participantId);

          const picks = round.tie
            ? [index < 8 ? first! : index < 16 ? second! : others[index % others.length]!]
            : shuffled(entryRows.filter((row) => row.participantId !== ballot.participantId))
                .sort((a, b) => entryRows.indexOf(a) * random() - entryRows.indexOf(b) * random())
                .slice(0, rules.maxVotes);

          for (const row of picks) {
            votes.push({ ballotId: ballot.id, entryId: row.id, rank: null });
          }
        });
      }

      if (votes.length > 0) {
        await tx.insert(model.votes).values(votes);
      }

      const scores = new Map<string, number>();

      for (const vote of votes) {
        const submissionId = [...entryBySubmission.values()].find((r) => r.id === vote.entryId)?.submissionId;

        if (submissionId) {
          scores.set(submissionId, (scores.get(submissionId) ?? 0) + (vote.rank === 1 ? 3 : 1));
        }
      }

      seededRounds.set(round.name, { id: created!.id, pool, scores });
    }
  }

  return {
    competitions: competitionSeeds.length,
    participants: participantTotal,
    submissions: submissionTotal,
    rounds: roundTotal,
    jurorLinks,
  };
});

await pool.end();

console.log(
  `✓ Södermalms Fotoklubb: ${result.competitions} competitions, ${result.participants} participants, ${result.submissions} submissions, ${result.rounds} judging rounds`,
);

console.log(`  owned by ${ownerEmail}; sign in with that email (the OTP code is logged by alchemy dev)`);

console.log(
  `  juror links (shown here only, the database keeps a hash):\n${result.jurorLinks.map((link) => `    ${link}`).join("\n")}`,
);
