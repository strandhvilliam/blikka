import { createFileRoute } from "@tanstack/react-router";
import { ballotsQuery } from "@/api/ballots.ts";
import { guestCaller } from "@/api/caller.ts";
import { liveCompetitionQuery, liveTopicsQuery, myParticipantQuery } from "@/api/live.ts";
import { EventPage } from "@/features/live/EventPage.tsx";
import { MAX_REFERENCE } from "@/lib/reference.ts";

// ?number=142 fills in the participant number in an event where people type the one they were given: it survives
// the trip through Google sign-in, and a QR code on a printed card can carry it.
type EventSearch = { number?: number; start?: true };

export const Route = createFileRoute("/e/$slug")({
  staticData: { translated: true },
  validateSearch: (search): EventSearch => {
    const number = Number(search.number);
    const valid = Number.isInteger(number) && number >= 1 && number <= MAX_REFERENCE;

    return {
      ...(valid && { number }),
      ...(search.start === true && { start: true as const }),
    };
  },
  loader: async ({ context, params }) => {
    const competition = await context.load(liveCompetitionQuery(params.slug));
    const { queryClient } = context;

    await queryClient.prefetchQuery(myParticipantQuery(competition.id));
    const participant = queryClient.getQueryData(myParticipantQuery(competition.id).queryKey);

    if (participant) {
      await Promise.all([
        queryClient.prefetchQuery(liveTopicsQuery(competition.id, participant.id)),
        queryClient.prefetchQuery(ballotsQuery(guestCaller(competition.id), competition.id)),
      ]);
    }

    return competition;
  },
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `${loaderData.name} · Blikka` : "Blikka" }] }),
  component: EventPage,
});
