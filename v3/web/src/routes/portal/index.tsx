import { createFileRoute } from "@tanstack/react-router";
import { ballotsQuery } from "@/api/ballots.ts";
import { sessionCaller } from "@/api/caller.ts";
import { myEventsQuery } from "@/api/live.ts";
import { PortalPage } from "@/features/portal/PortalPage.tsx";
import { parsePortalSearch } from "@/features/portal/portalSearch.ts";
import { m } from "@/paraglide/messages.js";

export const Route = createFileRoute("/portal/")({
  staticData: { translated: true },
  validateSearch: parsePortalSearch,
  loader: async ({ context }) => {
    if (context.session) {
      await Promise.all([
        context.queryClient.prefetchQuery(myEventsQuery(context.session.id)),
        context.queryClient.prefetchQuery(ballotsQuery(sessionCaller(context.session.id))),
      ]);
    }
  },
  head: () => ({ meta: [{ title: `${m.portal_title()} · Blikka` }] }),
  component: PortalPage,
});
