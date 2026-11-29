import { IconLock } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { classesQuery } from "@/api/classes.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { topicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { useCompetition } from "@/api/useCompetition.ts";
import { useNow } from "@/lib/useNow.ts";
import { useCan } from "@/api/useOrganization.ts";
import { ClassList, NewClass } from "./ClassList.tsx";
import { DivisionList, NewDivision } from "./DivisionList.tsx";

export function ClassesPage() {
  const competition = useCompetition();
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const { data: divisions } = useSuspenseQuery(divisionsQuery(competition.id));
  const { data: topics } = useSuspenseQuery(topicsQuery(competition.id));
  const opened = hasOpened(competition, useNow());
  const canWrite = useCan("competitions:write") && !opened;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <PageHeader title="Classes and divisions" description="What participants pick when they register." />
        {opened && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <IconLock aria-hidden className="size-4" />
            Submissions have opened, so these are fixed.
          </p>
        )}
      </div>
      <Group
        title="Classes"
        description="Each class gets only its range of topics."
        action={canWrite && topics.length > 0 && <NewClass competitionId={competition.id} topics={topics} />}
      >
        <ClassList competitionId={competition.id} classes={classes} topics={topics} canWrite={canWrite} />
      </Group>
      <Group
        title="Divisions"
        description="Every division gets the same topics. Judging and exports can split by them."
        action={canWrite && <NewDivision competitionId={competition.id} />}
      >
        <DivisionList competitionId={competition.id} divisions={divisions} canWrite={canWrite} />
      </Group>
    </div>
  );
}

function Group({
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
        <div className="flex min-w-[min(100%,16rem)] flex-1 flex-col gap-0.5">
          <h2 className="font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {action}
      </div>
      <Card className="overflow-hidden">{children}</Card>
    </section>
  );
}
