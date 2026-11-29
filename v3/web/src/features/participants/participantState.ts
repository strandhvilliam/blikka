import type { Participant, ParticipantStatus } from "@/api/participants.ts";
import type { StatusTone } from "@/components/StatusPill.tsx";

export const participantStates = [
  { value: "not_registered", label: "Not registered" },
  { value: "not_started", label: "Not started" },
  { value: "working", label: "Working" },
  { value: "finished", label: "Finished" },
] as const satisfies ReadonlyArray<{ value: ParticipantStatus; label: string }>;

// The pills the event and round badges use: dashed for not yet in, Live's dot while they're out shooting.
export const stateTones = {
  not_registered: "draft",
  not_started: "upcoming",
  working: "live",
  finished: "success",
} satisfies Record<ParticipantStatus, StatusTone>;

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
