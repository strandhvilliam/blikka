import { useMutation } from "@tanstack/react-query";
import { Link, createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { isApiError } from "@/api/client.ts";
import { createCompetitionMutation } from "@/api/competitions.ts";
import { organizationQuery } from "@/api/organizations.ts";
import { EventNameStep } from "@/components/EventNameStep.tsx";
import { setupQuestions } from "@/lib/setupQuestions.ts";

export const Route = createFileRoute("/dashboard/$organizationId_/events/new")({
  beforeLoad: async ({ context, params }) => {
    const organization = await context.queryClient.ensureQueryData(organizationQuery(params.organizationId));

    if (!organization) {
      throw notFound();
    }

    return { organization };
  },
  component: NewEvent,
});

function NewEvent() {
  const { organization } = Route.useRouteContext();
  const navigate = useNavigate();
  const create = useMutation(createCompetitionMutation(organization.id));
  const [name, setName] = useState("");
  const [timeZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const questions = setupQuestions({ topics: 0, order: "all" });

  return (
    <EventNameStep
      value={name}
      onChange={setName}
      progress={[1, questions.length]}
      exit={{
        label: "Cancel",
        link: <Link to="/dashboard/$organizationId" params={{ organizationId: organization.id }} />,
      }}
      draft={{
        name,
        topics: [],
        order: "all",
        minutes: null,
        window: { opens: "", closes: "", byHand: false },
        timeZone,
        classes: [],
        divisions: [],
        numbers: { mode: "assigned", reference_prefix: null, reference_digits: null },
        focus: "name",
      }}
      submit={() =>
        create.mutateAsync({ name: name.trim(), time_zone: timeZone }).then(
          (competition) =>
            navigate({
              to: "/dashboard/$organizationId/events/$competitionId/setup/$step",
              params: { organizationId: organization.id, competitionId: competition.id, step: "topics" },
            }),
          (error) =>
            isApiError(error, "CompetitionNameTaken")
              ? "That name is taken. Try another."
              : "Couldn't create the event. Try again.",
        )
      }
    />
  );
}
