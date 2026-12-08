import { useMutation, useSuspenseQueries } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Button } from "@ui-sdk/react/button";
import { classesQuery } from "@/api/classes.ts";
import { errorText } from "@/api/client.ts";
import { type Competition, publishCompetitionMutation } from "@/api/competitions.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import type { Topic } from "@/api/topics.ts";
import { Card } from "@/components/Card.tsx";
import { FormError } from "@/components/FormError.tsx";
import { SetupPreview, draftOf } from "@/components/SetupPreview.tsx";
import { formatReference, referenceModes } from "@/lib/reference.ts";
import type { SetupQuestion } from "@/lib/setupQuestions.ts";
import { stamp, zoneName } from "@/lib/timeZone.ts";

const orderWords = {
  all: "all at once",
  sequence: "one after another",
  separately: "on a schedule",
} as const;

export function DraftOverview({
  competition,
  topics,
  canWrite,
}: {
  competition: Competition;
  topics: Topic[];
  canWrite: boolean;
}) {
  const publish = useMutation(publishCompetitionMutation(competition.id));

  const [{ data: classes }, { data: divisions }] = useSuspenseQueries({
    queries: [classesQuery(competition.id), divisionsQuery(competition.id)],
  });

  const saved = draftOf(competition, topics, { classes, divisions });
  const draft = { ...saved, window: { ...saved.window, byHand: !saved.window.opens } };
  const scheduled = draft.topics.filter((topic) => topic.opens).length;
  const { opens, closes } = draft.window;

  const edit = (step: SetupQuestion, label: string) =>
    canWrite && (
      <Button
        data-variant="ghost"
        aria-label={label}
        className="no-underline hover:bg-foreground/5"
        render={
          <Link
            to="/dashboard/$organizationId/events/$competitionId/setup/$step"
            params={{ organizationId: competition.organization_id, competitionId: competition.id, step }}
            search={{ from: "overview" }}
          />
        }
      >
        Edit
      </Button>
    );

  return (
    <>
      <Card className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 ps-5 pe-3">
        <span aria-hidden className="size-2 shrink-0 rounded-full border border-muted-foreground" />
        <span className="font-medium">Draft</span>
        <span className="text-sm text-muted-foreground">
          Only your organization can see it.{topics.length === 0 && " Add a topic to publish it."}
        </span>
        {canWrite && (
          <Button
            data-variant="solid"
            className="ms-auto"
            disabled={publish.isPending || topics.length === 0}
            onClick={() => publish.mutate()}
          >
            Publish
          </Button>
        )}
      </Card>
      <FormError>
        {publish.isError &&
          errorText(
            publish.error,
            { CompetitionHasNoTopics: "Add a topic before publishing." },
            "Couldn't publish the event. Try again.",
          )}
      </FormError>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Card className="overflow-hidden">
          <div className="flex h-12 items-center border-b border-border px-5">
            <h2 className="font-semibold">Your event</h2>
          </div>
          <dl className="divide-y divide-border">
            <Answer label="Name" edit={edit("name", "Edit the name")}>
              <p className="wrap-anywhere">{competition.name}</p>
              <p className="font-mono text-xs text-muted-foreground wrap-anywhere">/e/{competition.slug}</p>
            </Answer>
            <Answer label="Topics" edit={edit("topics", "Edit the topics")}>
              {topics.length === 0 ? (
                <p className="flex items-center gap-2">
                  <span aria-hidden className="size-2 shrink-0 rounded-full bg-golden-hour" />
                  No topics yet
                </p>
              ) : (
                <>
                  <p>{topics.length === 1 ? "1 topic" : `${topics.length} topics, ${orderWords[draft.order]}`}</p>
                  {draft.order === "sequence" && (
                    <p className="font-mono text-xs text-muted-foreground">
                      {draft.minutes ? `${draft.minutes} MIN EACH` : "NO TIME LIMIT"}
                    </p>
                  )}
                  {draft.order === "separately" && (
                    <p className="font-mono text-xs text-muted-foreground">
                      {scheduled}/{topics.length} WITH TIMES
                    </p>
                  )}
                </>
              )}
            </Answer>
            {topics.length > 1 && (
              <Answer label="Classes" edit={edit("classes", "Edit the classes")}>
                <p className="wrap-anywhere">
                  {classes.length === 0 ? "None" : classes.map((entry) => entry.name).join(", ")}
                </p>
              </Answer>
            )}
            <Answer label="Divisions" edit={edit("divisions", "Edit the divisions")}>
              <p className="wrap-anywhere">
                {divisions.length === 0 ? "None" : divisions.map((entry) => entry.name).join(", ")}
              </p>
            </Answer>
            <Answer label="Numbers" edit={edit("numbers", "Edit how participants get their number")}>
              <p>{referenceModes.find((mode) => mode.value === competition.reference_mode)?.label}</p>
              <p className="font-mono text-xs text-muted-foreground">
                LIKE {formatReference(competition, competition.reference_digits ? 42 : 142)}
              </p>
            </Answer>
            <Answer label="Submissions" edit={edit("window", "Edit when photos can be submitted")}>
              {opens ? (
                <>
                  <p className="font-mono text-xs">
                    {stamp(opens)}
                    {closes ? ` – ${stamp(closes)}` : " · NO DEADLINE"}
                  </p>
                  <p className="font-mono text-xs text-muted-foreground uppercase">{zoneName(competition.time_zone)}</p>
                </>
              ) : (
                <>
                  <p>By hand</p>
                  <p className="text-sm text-muted-foreground">Once it's published, open them from Configuration.</p>
                </>
              )}
            </Answer>
          </dl>
        </Card>
        <SetupPreview draft={draft} />
      </div>
    </>
  );
}

function Answer({ label, edit, children }: { label: string; edit: ReactNode; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 px-5 py-4 sm:grid-cols-[8rem_minmax(0,1fr)_auto]">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="col-start-1 flex min-w-0 flex-col gap-1 sm:col-start-2 sm:row-start-1">{children}</dd>
      <div className="col-start-2 row-span-2 row-start-1 -my-1 sm:col-start-3 sm:row-span-1">{edit}</div>
    </div>
  );
}
