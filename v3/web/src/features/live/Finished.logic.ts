import type { LiveCompetition, LiveParticipant } from "@/api/live.ts";
import { fullName } from "@/lib/names.ts";
import { formatReference } from "@/lib/reference.ts";
import type { NumberedTopic } from "./LivePage.logic.ts";

export type ReceiptLine = {
  id: string;
  name: string | null;
  number: number;
  status: "done" | "missed";
};

// An assigned number stays off: it means nothing to the person. One photo whose topic has no distinct name is already
// confirmed by the headline.
export function entryReceipt(
  competition: Pick<
    LiveCompetition,
    "classes" | "divisions" | "reference_mode" | "reference_prefix" | "reference_digits"
  > & { readonly name?: string },
  participant: Pick<
    LiveParticipant,
    "first_name" | "last_name" | "email" | "class_id" | "division_id" | "reference" | "added_in_advance"
  >,
  topics: ReadonlyArray<Pick<NumberedTopic, "id" | "name" | "number" | "status">>,
) {
  const name = fullName(participant);
  const showNumber = competition.reference_mode === "typed" || participant.added_in_advance;

  const itemize = topics.length > 1 || topics.some((topic) => topic.name !== null && topic.name !== competition.name);

  return {
    title: name || participant.email,
    email: name ? participant.email : null,
    number: showNumber ? formatReference(competition, participant.reference) : null,
    className: competition.classes.find((group) => group.id === participant.class_id)?.name ?? null,
    division: competition.divisions.find((group) => group.id === participant.division_id)?.name ?? null,
    lines: itemize
      ? topics.flatMap((topic): ReceiptLine[] =>
          topic.status === "done" || topic.status === "missed" ? [{ ...topic, status: topic.status }] : [],
        )
      : [],
  };
}
