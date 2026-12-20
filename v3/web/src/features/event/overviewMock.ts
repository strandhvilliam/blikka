import type { Class } from "@/api/classes.ts";
import type { Topic } from "@/api/topics.ts";
import eventByCamera from "@/assets/landing/event-bycamera.jpg";
import eventFotomaraton from "@/assets/landing/event-fotomaraton.jpg";
import eventFujikina from "@/assets/landing/event-fujikina.jpg";
import heroCamera from "@/assets/landing/hero-camera.jpg";
import sampleArches from "@/assets/landing/sample-arches.jpg";
import sampleFacade from "@/assets/landing/sample-facade.jpg";
import sampleStreet from "@/assets/landing/sample-street.jpg";
import sampleTram from "@/assets/landing/sample-tram.jpg";

export type ValidationIssueKind = "window" | "exif" | "sequence" | "reference";

export type ValidationIssueCategory = {
  kind: ValidationIssueKind;
  label: string;
  description: string;
  count: number;
  severity: "failure" | "warning";
};

export type FlaggedSubmission = {
  id: string;
  reference: string;
  participantName: string;
  className: string;
  topicLabel: string;
  kind: ValidationIssueKind;
  reason: string;
  detail: string;
  timeAgo: string;
};

export type UploadPaceBucket = {
  id: string;
  label: string;
  uploads: number;
  cumulative: number | null;
  errors: number;
  state: "past" | "current" | "future";
};

export type MockClassProgress = {
  id: string;
  name: string;
  participants: number;
  finished: number;
  pct: number;
  avgPhotos: string;
  errors: number;
};

export type MockTopicCoverage = {
  id: string;
  position: number;
  name: string;
  done: number;
  eligible: number;
  pct: number;
  errors: number;
};

export type MockJurorProgress = {
  id: string;
  name: string;
  role: string;
  completedRounds: number;
  totalRounds: number;
  lastActive: string;
};

export type MarathonSnapshot = {
  metrics: {
    checkedIn: number;
    expectedParticipants: number;
    checkInPct: number;
    photosReceived: number;
    expectedPhotos: number;
    uploadRatePerMin: number;
    finished: number;
    finishPct: number;
    working: number;
    notStarted: number;
    validationErrors: number;
    criticalErrors: number;
  };
  pace: ReadonlyArray<UploadPaceBucket>;
  issueCategories: ReadonlyArray<ValidationIssueCategory>;
  flagged: ReadonlyArray<FlaggedSubmission>;
  classes: ReadonlyArray<MockClassProgress>;
  topics: ReadonlyArray<MockTopicCoverage>;
  jury: {
    totalRounds: number;
    completedRounds: number;
    activeRounds: number;
    jurors: ReadonlyArray<MockJurorProgress>;
  };
};

export type MockRoomPhoto = {
  id: string;
  reference: string;
  participantName: string;
  camera: string;
  settings: string;
  timeAgo: string;
  thumbUrl: string;
  fullUrl: string;
};

export type MockWaitingParticipant = {
  id: string;
  reference: string;
  name: string;
  joinedAgo: string;
};

export type RoomSnapshot = {
  themeName: string;
  joined: number;
  uploaded: number;
  waiting: number;
  uploadPct: number;
  recentPhotos: ReadonlyArray<MockRoomPhoto>;
  waitingParticipants: ReadonlyArray<MockWaitingParticipant>;
  peerVote: {
    voted: number;
    eligible: number;
    pct: number;
    tiedAtTop: boolean;
    topScore: number;
    closesIn: string;
  };
};

const DEFAULT_MARATHON_TOPICS = [
  "Morning Light",
  "Reflections",
  "In Motion",
  "Quiet Corner",
  "Red",
  "Shadows",
  "Close Up",
  "After Dark",
];

const DEFAULT_MARATHON_CLASSES = [
  { name: "24 hours", participants: 620, finished: 174, avgPhotos: "14.2 / 24", errors: 11 },
  { name: "12 hours", participants: 490, finished: 162, avgPhotos: "8.8 / 12", errors: 7 },
  { name: "8 hours", participants: 280, finished: 118, avgPhotos: "6.4 / 8", errors: 4 },
  { name: "Youth", participants: 110, finished: 46, avgPhotos: "5.9 / 8", errors: 1 },
];

const PACE_CURVE: ReadonlyArray<{
  label: string;
  uploads: number;
  errors: number;
  state: "past" | "current" | "future";
}> = [
  { label: "08:00", uploads: 420, errors: 2, state: "past" },
  { label: "08:30", uploads: 760, errors: 4, state: "past" },
  { label: "09:00", uploads: 980, errors: 3, state: "past" },
  { label: "09:30", uploads: 840, errors: 1, state: "past" },
  { label: "10:00", uploads: 1120, errors: 2, state: "past" },
  { label: "10:30", uploads: 1050, errors: 1, state: "past" },
  { label: "11:00", uploads: 910, errors: 2, state: "past" },
  { label: "11:30", uploads: 1290, errors: 3, state: "past" },
  { label: "12:00", uploads: 1460, errors: 2, state: "past" },
  { label: "12:30", uploads: 1380, errors: 1, state: "past" },
  { label: "13:00", uploads: 1210, errors: 2, state: "current" },
  { label: "13:30", uploads: 0, errors: 0, state: "future" },
  { label: "14:00", uploads: 0, errors: 0, state: "future" },
  { label: "14:30", uploads: 0, errors: 0, state: "future" },
  { label: "15:00", uploads: 0, errors: 0, state: "future" },
  { label: "15:30", uploads: 0, errors: 0, state: "future" },
];

const TOPIC_PCT_PROFILE = [94, 89, 84, 78, 71, 63, 44, 52, 68, 74, 58, 49];
const TOPIC_ERR_PROFILE = [3, 2, 1, 4, 2, 3, 6, 2, 1, 2, 3, 1];

const ROOM_ENTRIES: ReadonlyArray<{
  seed: string;
  reference: string;
  name: string;
  camera: string;
  settings: string;
  timeAgo: string;
}> = [
  {
    seed: "blikka-room-1",
    reference: "041",
    name: "Astrid Holm",
    camera: "Fujifilm X-T5",
    settings: "35mm f/2 1/250s",
    timeAgo: "18s ago",
  },
  {
    seed: "blikka-room-2",
    reference: "019",
    name: "Jonas Berg",
    camera: "Ricoh GR III",
    settings: "28mm f/2.8 1/125s",
    timeAgo: "1m ago",
  },
  {
    seed: "blikka-room-3",
    reference: "034",
    name: "Maja Ek",
    camera: "Sony A7 IV",
    settings: "50mm f/1.8 1/500s",
    timeAgo: "2m ago",
  },
  {
    seed: "blikka-room-4",
    reference: "008",
    name: "Oskar Lind",
    camera: "Leica Q3",
    settings: "28mm f/2 1/400s",
    timeAgo: "4m ago",
  },
  {
    seed: "blikka-room-5",
    reference: "027",
    name: "Freja Dahl",
    camera: "Canon EOS R6",
    settings: "35mm f/2.8 1/160s",
    timeAgo: "6m ago",
  },
  {
    seed: "blikka-room-6",
    reference: "052",
    name: "Linus Vik",
    camera: "iPhone 15 Pro",
    settings: "24mm f/1.8 1/120s",
    timeAgo: "7m ago",
  },
  {
    seed: "blikka-room-7",
    reference: "014",
    name: "Clara Sund",
    camera: "Nikon Zf",
    settings: "40mm f/2 1/320s",
    timeAgo: "9m ago",
  },
  {
    seed: "blikka-room-8",
    reference: "031",
    name: "Henrik Norr",
    camera: "Fujifilm X100VI",
    settings: "23mm f/2 1/200s",
    timeAgo: "11m ago",
  },
  {
    seed: "blikka-room-9",
    reference: "005",
    name: "Nora Falk",
    camera: "Sony A7C II",
    settings: "35mm f/2.8 1/100s",
    timeAgo: "14m ago",
  },
  {
    seed: "blikka-room-10",
    reference: "022",
    name: "Emil Strand",
    camera: "Olympus OM-5",
    settings: "25mm f/1.8 1/250s",
    timeAgo: "16m ago",
  },
];

// mock: sample marathon operations metrics, upload curve, validation errors, and jury status for the overview concept.
export function mockMarathonSnapshot(input: {
  competitionId: string;
  topics: ReadonlyArray<Topic>;
  classes: ReadonlyArray<Class>;
}): MarathonSnapshot {
  const { competitionId, topics, classes } = input;

  const topicSource =
    topics.length > 1
      ? topics.map((topic) => ({ id: topic.id, position: topic.position, name: topic.name }))
      : DEFAULT_MARATHON_TOPICS.map((name, index) => ({
          id: `${competitionId}-mock-topic-${index + 1}`,
          position: index + 1,
          name,
        }));

  const topicRows: Array<MockTopicCoverage> = topicSource.slice(0, 12).map((topic, index) => {
    const pct = TOPIC_PCT_PROFILE[index % TOPIC_PCT_PROFILE.length] ?? 68;
    const errors = TOPIC_ERR_PROFILE[index % TOPIC_ERR_PROFILE.length] ?? 2;
    const eligible = index < 4 ? 1284 : 960;
    const done = Math.round((eligible * pct) / 100);

    return {
      id: topic.id,
      position: topic.position,
      name: topic.name,
      done,
      eligible,
      pct,
      errors,
    };
  });

  const classRows: Array<MockClassProgress> =
    classes.length > 0
      ? classes.map((entry, index) => {
          const base =
            DEFAULT_MARATHON_CLASSES[index % DEFAULT_MARATHON_CLASSES.length] ?? DEFAULT_MARATHON_CLASSES[0]!;

          const pct = Math.round((base.finished / base.participants) * 100);

          return {
            id: entry.id,
            name: entry.name,
            participants: base.participants,
            finished: base.finished,
            pct,
            avgPhotos: `${Math.min(entry.topic_count, Math.max(1, Math.round(entry.topic_count * 0.72)))} / ${entry.topic_count}`,
            errors: base.errors,
          };
        })
      : DEFAULT_MARATHON_CLASSES.map((entry, index) => ({
          id: `${competitionId}-mock-class-${index + 1}`,
          name: entry.name,
          participants: entry.participants,
          finished: entry.finished,
          pct: Math.round((entry.finished / entry.participants) * 100),
          avgPhotos: entry.avgPhotos,
          errors: entry.errors,
        }));

  const topicLabel = (index: number) => {
    const entry = topicRows[index % topicRows.length];

    return entry ? `${String(entry.position).padStart(2, "0")} ${entry.name}` : "01 Morning Light";
  };

  const classLabel = (index: number) => classRows[index % classRows.length]?.name ?? "24 hours";

  const flagged: Array<FlaggedSubmission> = [
    {
      id: "flag-1",
      reference: "0412",
      participantName: "Karin Sjöberg",
      className: classLabel(0),
      topicLabel: topicLabel(0),
      kind: "window",
      reason: "Shot outside event window",
      detail: "EXIF 07:42:18, 18 min before submissions opened",
      timeAgo: "3m ago",
    },
    {
      id: "flag-2",
      reference: "1187",
      participantName: "Daniel Lindqvist",
      className: classLabel(1),
      topicLabel: topicLabel(6),
      kind: "exif",
      reason: "Missing EXIF metadata",
      detail: "Camera timestamp stripped, possible Lightroom export",
      timeAgo: "7m ago",
    },
    {
      id: "flag-3",
      reference: "0829",
      participantName: "Sofia Engström",
      className: classLabel(0),
      topicLabel: topicLabel(3),
      kind: "sequence",
      reason: "Out-of-order shot timestamp",
      detail: "Taken 11 min before previous topic photo",
      timeAgo: "12m ago",
    },
    {
      id: "flag-4",
      reference: "1492",
      participantName: "Marcus Nyman",
      className: classLabel(2),
      topicLabel: topicLabel(1),
      kind: "reference",
      reason: "Unmatched bib number",
      detail: "Typed #1492 not found in checked-in participants",
      timeAgo: "19m ago",
    },
    {
      id: "flag-5",
      reference: "0204",
      participantName: "Hanna Ekström",
      className: classLabel(0),
      topicLabel: topicLabel(5),
      kind: "window",
      reason: "Shot outside event window",
      detail: "Camera clock offset suspected (EXIF date 2025-11-04)",
      timeAgo: "24m ago",
    },
    {
      id: "flag-6",
      reference: "0651",
      participantName: "Viktor Holmberg",
      className: classLabel(1),
      topicLabel: topicLabel(4),
      kind: "exif",
      reason: "Missing EXIF metadata",
      detail: "PNG upload without original camera headers",
      timeAgo: "31m ago",
    },
  ];

  let runningTotal = 0;

  const pace: Array<UploadPaceBucket> = PACE_CURVE.map((bucket, index) => {
    if (bucket.state !== "future") {
      runningTotal += bucket.uploads;
    }

    return {
      id: `${competitionId}-pace-${index}`,
      ...bucket,
      cumulative: bucket.state === "future" ? null : runningTotal,
    };
  });

  return {
    metrics: {
      checkedIn: 1284,
      expectedParticipants: 1500,
      checkInPct: 86,
      photosReceived: 11420,
      expectedPhotos: 18000,
      uploadRatePerMin: 48,
      finished: 412,
      finishPct: 32,
      working: 748,
      notStarted: 124,
      validationErrors: 23,
      criticalErrors: 9,
    },
    pace,
    issueCategories: [
      {
        kind: "window",
        label: "Outside window",
        description: "EXIF timestamp falls before start or after close",
        count: 9,
        severity: "failure",
      },
      {
        kind: "exif",
        label: "Missing EXIF",
        description: "Stripped camera headers or exported edit",
        count: 7,
        severity: "warning",
      },
      {
        kind: "sequence",
        label: "Out of order",
        description: "Photo timestamp precedes an earlier topic",
        count: 4,
        severity: "warning",
      },
      {
        kind: "reference",
        label: "Bib mismatch",
        description: "Typed number does not match a checked-in entrant",
        count: 3,
        severity: "failure",
      },
    ],
    flagged,
    classes: classRows,
    topics: topicRows,
    jury: {
      totalRounds: topicRows.length + classRows.length,
      completedRounds: Math.max(1, topicRows.length + classRows.length - 4),
      activeRounds: 4,
      jurors: [
        {
          id: "juror-1",
          name: "Eva Lindström",
          role: "Lead juror",
          completedRounds: 12,
          totalRounds: 12,
          lastActive: "Done",
        },
        {
          id: "juror-2",
          name: "Anders Käll",
          role: "Documentary",
          completedRounds: 11,
          totalRounds: 12,
          lastActive: "4m ago",
        },
        {
          id: "juror-3",
          name: "Sara Almqvist",
          role: "Editorial",
          completedRounds: 9,
          totalRounds: 12,
          lastActive: "12m ago",
        },
        {
          id: "juror-4",
          name: "Johan Berglund",
          role: "Street",
          completedRounds: 6,
          totalRounds: 12,
          lastActive: "1h ago",
        },
        {
          id: "juror-5",
          name: "Mina Park",
          role: "Guest juror",
          completedRounds: 12,
          totalRounds: 12,
          lastActive: "Done",
        },
      ],
    },
  };
}

// mock: sample room-scale metrics, incoming photos, stragglers, and peer voting turnout for the by-camera concept.
export function mockRoomSnapshot(input: {
  competitionId: string;
  competitionName: string;
  topics: ReadonlyArray<Topic>;
}): RoomSnapshot {
  const { competitionId, competitionName, topics } = input;
  const themeName = topics[0]?.name ?? competitionName;

  const sampleAssets = [
    sampleArches,
    sampleFacade,
    sampleStreet,
    sampleTram,
    eventByCamera,
    eventFotomaraton,
    eventFujikina,
    heroCamera,
  ];

  const recentPhotos: Array<MockRoomPhoto> = ROOM_ENTRIES.map((entry, index) => {
    const asset = sampleAssets[index % sampleAssets.length]!;

    return {
      id: `${competitionId}-${entry.seed}`,
      reference: entry.reference,
      participantName: entry.name,
      camera: entry.camera,
      settings: entry.settings,
      timeAgo: entry.timeAgo,
      thumbUrl: asset,
      fullUrl: asset,
    };
  });

  return {
    themeName,
    joined: 54,
    uploaded: 41,
    waiting: 13,
    uploadPct: 76,
    recentPhotos,
    waitingParticipants: [
      { id: "wait-1", reference: "048", name: "Maya Lind", joinedAgo: "22m ago" },
      { id: "wait-2", reference: "051", name: "Erik Nyström", joinedAgo: "19m ago" },
      { id: "wait-3", reference: "044", name: "Tove Sandberg", joinedAgo: "16m ago" },
      { id: "wait-4", reference: "053", name: "Filip Wallin", joinedAgo: "11m ago" },
      { id: "wait-5", reference: "049", name: "Ida Forsberg", joinedAgo: "8m ago" },
      { id: "wait-6", reference: "054", name: "Leo Lund", joinedAgo: "3m ago" },
    ],
    peerVote: {
      voted: 36,
      eligible: 54,
      pct: 67,
      tiedAtTop: true,
      topScore: 9,
      closesIn: "14m left",
    },
  };
}
