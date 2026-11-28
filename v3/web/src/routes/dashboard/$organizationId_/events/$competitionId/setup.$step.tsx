import { createFileRoute, notFound } from "@tanstack/react-router";
import { classesQuery } from "@/api/classes.ts";
import { competitionQuery } from "@/api/competitions.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { topicsQuery } from "@/api/topics.ts";
import { SetupPage } from "@/features/setup/SetupPage.tsx";
import { isSetupQuestion } from "@/lib/setupQuestions.ts";

// ?from=overview: one part of the setup was opened from the event's overview, and goes back there when it's done.
type SetupSearch = { from?: "overview" };

export const Route = createFileRoute("/dashboard/$organizationId_/events/$competitionId/setup/$step")({
  validateSearch: (search): SetupSearch => (search.from === "overview" ? { from: "overview" } : {}),
  beforeLoad: async ({ context, params }) => {
    const competition = await context.load(competitionQuery(params.competitionId));

    if (!isSetupQuestion(params.step) || competition.organization_id !== params.organizationId) {
      throw notFound();
    }
  },
  loader: ({ context, params }) =>
    Promise.all([
      context.load(topicsQuery(params.competitionId)),
      context.load(classesQuery(params.competitionId)),
      context.load(divisionsQuery(params.competitionId)),
    ]),
  component: SetupPage,
});
