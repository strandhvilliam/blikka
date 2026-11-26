import type { Participant } from "@/api/participants.ts";
import { parseReference } from "./reference.ts";

export type ParticipantState = "not-registered" | "not-started" | "working" | "finished";

export const participantStates = [
  { value: "not-registered", label: "Not registered" },
  { value: "not-started", label: "Not started" },
  { value: "working", label: "Working" },
  { value: "finished", label: "Finished" },
] as const satisfies ReadonlyArray<{ value: ParticipantState; label: string }>;

// Finished means nothing is left to do, so someone who missed a topic still finishes.
export function stateOf(participant: Pick<Participant, "registered_at" | "topics">): ParticipantState {
  if (!participant.registered_at) {
    return "not-registered";
  }

  if (!participant.topics.includes("done")) {
    return "not-started";
  }

  if (participant.topics.some((status) => status === "open" || status === "locked")) {
    return "working";
  }

  return "finished";
}

export type SortKey = "number" | "name" | "topics" | "now" | "last";

export type Sort = { key: SortKey; descending: boolean };

const time = (iso: string | null) => (iso ? new Date(iso).getTime() : Infinity);
const order = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1);
const doneCount = (participant: Participant) => participant.topics.filter((status) => status === "done").length;

// Ascending is the question asked on the day: who is behind, who runs out of time first, who has gone quiet longest.
const compare: Record<SortKey, (a: Participant, b: Participant) => number> = {
  number: (a, b) => a.reference - b.reference,
  name: (a, b) => (a.name || a.email).localeCompare(b.name || b.email),
  topics: (a, b) => doneCount(a) - doneCount(b),
  now: (a, b) => order(time(a.open_until), time(b.open_until)),
  last: (a, b) => order(time(a.last_submitted_at ?? a.registered_at), time(b.last_submitted_at ?? b.registered_at)),
};

// The number someone reads off a card comes first, above names and emails that contain it. Sorting by progress keeps
// people who haven't registered at the bottom either way, and ties go by number.
export function findParticipants(
  participants: ReadonlyArray<Participant>,
  prefix: string | null,
  text: string,
  sort: Sort = { key: "number", descending: false },
): Participant[] {
  const query = text.trim().toLocaleLowerCase();
  const reference = parseReference(prefix, text);
  const direction = sort.descending ? -1 : 1;
  const byProgress = sort.key !== "number" && sort.key !== "name";

  return participants
    .filter(
      (participant) =>
        participant.reference === reference ||
        participant.name.toLocaleLowerCase().includes(query) ||
        participant.email.toLocaleLowerCase().includes(query),
    )
    .toSorted(
      (a, b) =>
        Number(b.reference === reference) - Number(a.reference === reference) ||
        (byProgress ? Number(Boolean(b.registered_at)) - Number(Boolean(a.registered_at)) : 0) ||
        direction * compare[sort.key](a, b) ||
        a.reference - b.reference,
    );
}

const stripeColors = {
  // Done in Blue hour reads as progress without the weight of ink; the topic in hand is a lighter step of the same blue.
  done: "var(--color-blue-hour)",
  open: "color-mix(in oklab, var(--color-blue-hour) 40%, transparent)",
  // A gap, a little darker than one still to come: the Status badge is what flags missed topics, and red here made
  // a no-show the loudest row in the list.
  missed: "color-mix(in oklab, var(--color-muted-foreground) 40%, transparent)",
  locked: "color-mix(in oklab, var(--color-muted-foreground) 18%, transparent)",
};

// One background for a whole row of topics, so 5,000 participants with 24 topics each stay 5,000 elements.
export function topicStripe(topics: Participant["topics"], gap = "2px") {
  const step = `(100% + ${gap}) / ${topics.length}`;

  const stops = topics.map(
    (status, index) =>
      `${stripeColors[status]} calc(${index} * ${step}) calc(${index + 1} * ${step} - ${gap}), transparent 0 calc(${index + 1} * ${step})`,
  );

  return `linear-gradient(to right, ${stops.join(", ")})`;
}
