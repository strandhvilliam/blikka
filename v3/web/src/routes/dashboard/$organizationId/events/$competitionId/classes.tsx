import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { classesQuery } from "@/api/classes.ts";
import { topicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.tsx";
import { ClassList, NewClass } from "@/components/ClassList.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { hasOpened } from "@/lib/competitionStatus.ts";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/classes")({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(classesQuery(params.competitionId)),
      context.queryClient.ensureQueryData(topicsQuery(params.competitionId)),
    ]),
  component: Classes,
});

function Classes() {
  const { competition, organization } = Route.useRouteContext();
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const { data: topics } = useSuspenseQuery(topicsQuery(competition.id));
  const opened = hasOpened(competition);
  const canWrite = organization.permissions.includes("competitions:write") && !opened;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Classes"
        description={
          opened
            ? "Participants pick a class when they enter, and get only its range of topics. Submissions have opened, so the classes are fixed."
            : "Participants pick a class when they enter, and get only its range of topics."
        }
      >
        {canWrite && topics.length > 0 && <NewClass competitionId={competition.id} topics={topics} />}
      </PageHeader>
      <Card className="overflow-hidden">
        <ClassList competitionId={competition.id} classes={classes} topics={topics} canWrite={canWrite} />
      </Card>
    </div>
  );
}
