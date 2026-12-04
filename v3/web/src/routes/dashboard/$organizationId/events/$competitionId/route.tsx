import { Outlet, createFileRoute, notFound, useMatchRoute } from "@tanstack/react-router";
import { competitionQuery } from "@/api/competitions.ts";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId")({
  loader: async ({ context, params }) => {
    const competition = await context.load(competitionQuery(params.competitionId));

    if (competition.organization_id !== params.organizationId) {
      throw notFound();
    }
  },
  component: EventLayout,
});

function EventLayout() {
  const matchRoute = useMatchRoute();

  const wide =
    matchRoute({ to: "/dashboard/$organizationId/events/$competitionId" }) ||
    matchRoute({ to: "/dashboard/$organizationId/events/$competitionId/participants" }) ||
    matchRoute({ to: "/dashboard/$organizationId/events/$competitionId/participants/$participantId" });

  return (
    <main className={`mx-auto flex w-full flex-col gap-6 px-4 py-6 md:px-8 ${wide ? "" : "max-w-6xl"}`}>
      <Outlet />
    </main>
  );
}
