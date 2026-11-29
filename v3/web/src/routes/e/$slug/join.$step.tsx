import { createFileRoute, redirect } from "@tanstack/react-router";
import { myParticipantQuery } from "@/api/live.ts";
import { EntryPage } from "@/features/live/EntryPage.tsx";
import { parseEventNumberSearch } from "@/features/live/eventSearch.ts";
import { windowState } from "@/lib/window.ts";
import { m } from "@/paraglide/messages.js";

export const Route = createFileRoute("/e/$slug/join/$step")({
  staticData: { surface: "muted" },
  validateSearch: parseEventNumberSearch,
  loader: async ({ context, params }) => {
    const participant = await context.load(myParticipantQuery(context.competition.id));

    if (participant || windowState(context.competition) === "closed") {
      throw redirect({ to: "/e/$slug", params: { slug: params.slug } });
    }

    return context.competition;
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${m.live_entry_title()} · ${loaderData.name} · Blikka` : "Blikka" }],
  }),
  component: EntryPage,
});
