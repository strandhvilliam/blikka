import { createFileRoute, redirect } from "@tanstack/react-router";
import { liveCompetitionQuery, myParticipantQuery } from "@/api/live.ts";
import { EntryPage } from "@/features/live/EntryPage.tsx";
import { MAX_REFERENCE } from "@/lib/reference.ts";
import { m } from "@/paraglide/messages.js";
import { windowState } from "@/lib/window.ts";

// ?number=142 from a QR code on a printed card fills in the number step.
type JoinSearch = { number?: number };

export const Route = createFileRoute("/e/$slug_/join/$step")({
  staticData: { translated: true },
  validateSearch: (search): JoinSearch => {
    const number = Number(search.number);

    return Number.isInteger(number) && number >= 1 && number <= MAX_REFERENCE ? { number } : {};
  },
  loader: async ({ context, params }) => {
    const competition = await context.load(liveCompetitionQuery(params.slug));
    const { queryClient } = context;

    await queryClient.prefetchQuery(myParticipantQuery(competition.id));

    if (
      queryClient.getQueryData(myParticipantQuery(competition.id).queryKey) ||
      windowState(competition) === "closed"
    ) {
      throw redirect({ to: "/e/$slug", params: { slug: params.slug } });
    }

    return competition;
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${m.live_entry_title()} · ${loaderData.name} · Blikka` : "Blikka" }],
  }),
  component: EntryPage,
});
