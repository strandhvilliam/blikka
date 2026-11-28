import { createFileRoute } from "@tanstack/react-router";
import { liveCompetitionQuery } from "@/api/live.ts";
import { EventPage } from "@/features/live/EventPage.tsx";
import { MAX_REFERENCE } from "@/lib/reference.ts";

// ?number=142 fills in the participant number in an event where people type the one they were given: it survives
// the trip through Google sign-in, and a QR code on a printed card can carry it. ?as=guest, from the dashboard,
// starts an organizer trying the event as a guest.
type EventSearch = { number?: number; as?: "guest" };

export const Route = createFileRoute("/e/$slug")({
  validateSearch: (search): EventSearch => {
    const number = Number(search.number);
    const valid = Number.isInteger(number) && number >= 1 && number <= MAX_REFERENCE;

    return { ...(valid && { number }), ...(search.as === "guest" && { as: "guest" as const }) };
  },
  loader: ({ context, params }) => context.load(liveCompetitionQuery(params.slug)),
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `${loaderData.name} · Blikka` : "Blikka" }] }),
  component: EventPage,
});
