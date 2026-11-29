import { createFileRoute } from "@tanstack/react-router";
import { parsePortalSearch } from "@/features/portal/portalSearch.ts";

export const Route = createFileRoute("/portal")({
  staticData: { translated: true, surface: "muted" },
  validateSearch: parsePortalSearch,
});
