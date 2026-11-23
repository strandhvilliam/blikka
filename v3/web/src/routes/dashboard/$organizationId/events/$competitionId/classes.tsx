import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { classesQuery } from "@/api/classes.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { topicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.tsx";
import { ClassList, NewClass } from "@/components/ClassList.tsx";
import { DivisionList, NewDivision } from "@/components/DivisionList.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { hasOpened } from "@/lib/competitionStatus.ts";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/classes")({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(classesQuery(params.competitionId)),
      context.queryClient.ensureQueryData(divisionsQuery(params.competitionId)),
      context.queryClient.ensureQueryData(topicsQuery(params.competitionId)),
    ]),
  component: Classes,
});

function Classes() {
  const { competition, organization } = Route.useRouteContext();
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const { data: divisions } = useSuspenseQuery(divisionsQuery(competition.id));
  const { data: topics } = useSuspenseQuery(topicsQuery(competition.id));
  const opened = hasOpened(competition);
  const canWrite = organization.permissions.includes("competitions:write") && !opened;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Classes and divisions"
        description={
          opened
            ? "What participants pick when they register. Submissions have opened, so these are fixed."
            : "What participants pick when they register."
        }
      />
      <Section
        title="Classes"
        description="Each class gets only its range of topics."
        action={canWrite && topics.length > 0 && <NewClass competitionId={competition.id} topics={topics} />}
      >
        <ClassList competitionId={competition.id} classes={classes} topics={topics} canWrite={canWrite} />
      </Section>
      <Section
        title="Divisions"
        description="Every division gets the same topics. Judging and exports can split by them."
        action={canWrite && <NewDivision competitionId={competition.id} />}
      >
        <DivisionList competitionId={competition.id} divisions={divisions} canWrite={canWrite} />
      </Section>
    </div>
  );
}

function Section({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: string;
  action: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {action}
      </div>
      <Card className="overflow-hidden">{children}</Card>
    </section>
  );
}
