import { type TopicOrder, topicOrder } from "./topicOrder.ts";

export type EventStructure = "single" | "multi" | "paced";

export type JudgingModel = "none" | "peer" | "jury" | "mixed";

export type EnrollmentModel = "open" | "roster";

export type EventScale = "room" | "crowd";

export type OverviewLayout = "room" | "operations";

export type EventProfile = {
  structure: EventStructure;
  order: TopicOrder;
  judging: JudgingModel;
  enrollment: EnrollmentModel;
  scale: EventScale;
  hasGroups: boolean;
  layout: OverviewLayout;
};

export type EventProfileInput = {
  competition: {
    topics_in_sequence: boolean;
    reference_mode: "assigned" | "typed";
  };
  topics: ReadonlyArray<{ opens_at: string | null }>;
  classes: ReadonlyArray<{ id: string }>;
  divisions: ReadonlyArray<{ id: string }>;
  rounds: ReadonlyArray<{ voters: "jury" | "participants" }>;
  registered: number;
  notRegistered: number;
};

const CROWD_THRESHOLD = 150;

function deriveJudgingModel(rounds: ReadonlyArray<{ voters: "jury" | "participants" }>): JudgingModel {
  let hasPeer = false;
  let hasJury = false;

  for (const round of rounds) {
    if (round.voters === "participants") {
      hasPeer = true;
    } else {
      hasJury = true;
    }
  }

  if (hasPeer && hasJury) {
    return "mixed";
  }

  if (hasPeer) {
    return "peer";
  }

  if (hasJury) {
    return "jury";
  }

  return "none";
}

export function deriveEventProfile(input: EventProfileInput): EventProfile {
  const { competition, topics, classes, divisions, rounds, registered, notRegistered } = input;
  const order = topicOrder(competition, topics);
  const structure: EventStructure = topics.length <= 1 ? "single" : order === "all" ? "multi" : "paced";
  const judging = deriveJudgingModel(rounds);
  const enrollment: EnrollmentModel = competition.reference_mode === "typed" || notRegistered > 0 ? "roster" : "open";
  const hasGroups = classes.length > 0 || divisions.length > 0;
  const totalParticipants = registered + notRegistered;
  const scale: EventScale = totalParticipants >= CROWD_THRESHOLD ? "crowd" : "room";

  const isRoomEvent =
    structure === "single" && !hasGroups && enrollment === "open" && scale === "room" && judging !== "jury";

  return {
    structure,
    order,
    judging,
    enrollment,
    scale,
    hasGroups,
    layout: isRoomEvent ? "room" : "operations",
  };
}
