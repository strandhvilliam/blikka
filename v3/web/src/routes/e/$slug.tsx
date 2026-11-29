import { createFileRoute, redirect } from "@tanstack/react-router";
import { liveCompetitionQuery, myParticipantQuery } from "@/api/live.ts";
import { EventPage } from "@/features/live/EventPage.tsx";
import { MAX_REFERENCE } from "@/lib/reference.ts";

// ?number=142 fills in the participant number in an event where people type the one they were given: a QR code on a
// printed card can carry it, and the way in takes it along to the number step.
type EventSearch = { number?: number };

export const Route = createFileRoute("/e/$slug")({
  staticData: { translated: true },
  validateSearch: (search): EventSearch => {
    const number = Number(search.number);
    const valid = Number.isInteger(number) && number >= 1 && number <= MAX_REFERENCE;

    return valid ? { number } : {};
  },
  loader: async ({ context, params }) => {
    const competition = await context.load(liveCompetitionQuery(params.slug));
    const { queryClient } = context;

    await queryClient.prefetchQuery(myParticipantQuery(competition.id));
    const participant = queryClient.getQueryData(myParticipantQuery(competition.id).queryKey);

    // A registered participant has their own page for the day.
    if (participant) {
      throw redirect({ to: "/e/$slug/live", params });
    }

    return competition;
  },
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `${loaderData.name} · Blikka` : "Blikka" }] }),
  component: EventPage,
});
