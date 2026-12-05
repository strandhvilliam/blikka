import { createFileRoute, notFound } from "@tanstack/react-router";
import { classesQuery } from "@/api/classes.ts";
import { competitionQuery } from "@/api/competitions.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { topicsQuery } from "@/api/topics.ts";
import { SetupPage } from "@/features/setup/SetupPage.tsx";
import { type SetupTemplate, isSetupQuestion } from "@/lib/setupQuestions.ts";

type SetupSearch = { from?: "overview"; template?: SetupTemplate };

export const Route = createFileRoute("/dashboard/$organizationId_/events/$competitionId/setup/$step")({
  validateSearch: (search): SetupSearch => {
    const parsed: SetupSearch = {};

    if (search.from === "overview") {
      parsed.from = "overview";
    }

    if (search.template === "marathon" || search.template === "by-camera") {
      parsed.template = search.template;
    }

    return parsed;
  },
  beforeLoad: ({ params }) => {
    if (!isSetupQuestion(params.step)) {
      throw notFound();
    }
  },
  loader: async ({ context, params }) => {
    const [competition] = await Promise.all([
      context.load(competitionQuery(params.competitionId)),
      context.load(topicsQuery(params.competitionId)),
      context.load(classesQuery(params.competitionId)),
      context.load(divisionsQuery(params.competitionId)),
    ]);

    if (competition.organization_id !== params.organizationId) {
      throw notFound();
    }
  },
  component: SetupPage,
});
