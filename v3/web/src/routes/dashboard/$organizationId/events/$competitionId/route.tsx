import { Outlet, createFileRoute, notFound, useMatchRoute } from "@tanstack/react-router";
import { competitionQuery } from "@/api/competitions.ts";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId")({
  // Answers not found for an event that isn't this organization's. The pages read it through useCompetition.
  beforeLoad: async ({ context, params }) => {
    const competition = await context.load(competitionQuery(params.competitionId));

    if (competition.organization_id !== params.organizationId) {
      throw notFound();
    }
  },
  component: EventLayout,
});

function EventLayout() {
  // The participants table and a participant's photos take the whole width; the other pages read better at a measure.
  const matchRoute = useMatchRoute();

  const wide =
    matchRoute({ to: "/dashboard/$organizationId/events/$competitionId/participants" }) ||
    matchRoute({ to: "/dashboard/$organizationId/events/$competitionId/participants/$participantId" });

  return (
    <main className={`mx-auto flex w-full flex-col gap-6 px-4 py-6 md:px-8 ${wide ? "" : "max-w-6xl"}`}>
      <Outlet />
    </main>
  );
}
