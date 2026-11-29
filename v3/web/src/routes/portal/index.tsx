import { createFileRoute } from "@tanstack/react-router";
import { PortalPage } from "@/features/portal/PortalPage.tsx";
import { parsePortalSearch } from "@/features/portal/portalSearch.ts";
import { m } from "@/paraglide/messages.js";

export const Route = createFileRoute("/portal/")({
  staticData: { translated: true },
  validateSearch: parsePortalSearch,
  head: () => ({ meta: [{ title: `${m.portal_title()} · Blikka` }] }),
  component: PortalPage,
});
