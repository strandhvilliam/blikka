import { IconArrowLeft, IconListNumbers } from "@tabler/icons-react";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import { Field, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input, InputGroup } from "@ui-sdk/react/input";
import { classesQuery } from "@/api/classes.ts";
import { isApiError } from "@/api/client.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import {
  deleteParticipantMutation,
  type Participant,
  participantQuery,
  submissionsQuery,
  updateParticipantMutation,
} from "@/api/participants.ts";
import { topicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.tsx";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { formatReference, parseReference, type ReferenceFormat } from "@/lib/reference.ts";
import { formatIn } from "@/lib/timeZone.ts";
import { useNow } from "@/lib/useNow.ts";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/participants_/$participantId")({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(participantQuery(params.participantId)),
      context.queryClient.ensureQueryData(submissionsQuery(params.participantId)),
      context.queryClient.ensureQueryData(topicsQuery(params.competitionId)),
      context.queryClient.ensureQueryData(classesQuery(params.competitionId)),
      context.queryClient.ensureQueryData(divisionsQuery(params.competitionId)),
    ]),
  component: ParticipantDetail,
});

function ParticipantDetail() {
  const { competition, organization } = Route.useRouteContext();
  const { participantId } = Route.useParams();
  const { data: participant } = useSuspenseQuery(participantQuery(participantId));
  const { data: submissions } = useSuspenseQuery(submissionsQuery(participantId));
  const { data: allTopics } = useSuspenseQuery(topicsQuery(competition.id));
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const entered = classes.find((entry) => entry.id === participant.class_id);
  const { data: divisions } = useSuspenseQuery(divisionsQuery(competition.id));
  const division = divisions.find((entry) => entry.id === participant.division_id);
  const offset = entered ? entered.first_position - 1 : 0;
  const topics = entered ? allTopics.slice(offset, offset + entered.topic_count) : allTopics;
  const remove = useMutation(deleteParticipantMutation(competition.id));
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const canWrite = organization.permissions.includes("participants:write");
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const doneAt = new Map(submissions.map((submission) => [submission.topic_id, submission.created_at]));
  const now = useNow();
  const closed = competition.closes_at !== null && new Date(competition.closes_at) <= now;
  const name = participant.name || participant.email;

  return (
    <div className="flex flex-col gap-6">
      <Link
        to="/dashboard/$organizationId/events/$competitionId/participants"
        params={params}
        className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground no-underline hover:text-foreground"
      >
        <IconArrowLeft aria-hidden className="size-4" />
        Participants
      </Link>
      <PageHeader
        title={name}
        description={
          <>
            No. <span className="font-mono">{formatReference(competition, participant.reference)}</span> ·{" "}
            {participant.email} · {participant.signed_in ? "Account" : "Guest"}
            {entered && ` · ${entered.name}`}
            {division && ` · ${division.name}`} · entered{" "}
            <span className="font-mono text-xs">
              {formatIn(new Date(participant.created_at), competition.time_zone)}
            </span>
          </>
        }
      >
        {canWrite && (
          <>
            <ChangeNumber participant={participant} format={competition} name={name} />
            <Button data-variant="destructive" onClick={() => setConfirming(true)}>
              Delete entry
            </Button>
          </>
        )}
      </PageHeader>
      <Card className="overflow-hidden">
        <div className="flex h-12 items-center gap-2 border-b border-border px-5">
          <h2 className="font-semibold">Topics</h2>
          <span className="font-mono text-xs text-muted-foreground">
            {participant.submissions}/{topics.length}
          </span>
        </div>
        {topics.length === 0 ? (
          <EmptyState icon={IconListNumbers} title="No topics yet" description="Add topics to the event first." />
        ) : (
          <ol className="divide-y divide-border">
            {topics.map((topic, index) => {
              const at = doneAt.get(topic.id);

              return (
                <li key={topic.id} className="flex min-h-11 items-center gap-3 px-5 py-2 text-sm">
                  <span className="w-5 shrink-0 text-end font-mono text-xs text-muted-foreground">
                    {String(offset + index + 1).padStart(2, "0")}
                  </span>
                  <span className="min-w-0 flex-1 font-medium wrap-anywhere">{topic.name}</span>
                  <TopicStatus at={at} closed={closed} timeZone={competition.time_zone} />
                </li>
              );
            })}
          </ol>
        )}
      </Card>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete ${name}'s entry?`}
        description="They're removed from the event and their submissions stop counting. They can enter again with the same email."
        action="Delete entry"
        onConfirm={() =>
          remove
            .mutateAsync(participant.id)
            .then(() => navigate({ to: "/dashboard/$organizationId/events/$competitionId/participants", params }))
        }
        failure="Couldn't delete the entry. Try again."
      />
    </div>
  );
}

function ChangeNumber({
  participant,
  format,
  name,
}: {
  participant: Participant;
  format: ReferenceFormat;
  name: string;
}) {
  const prefix = format.reference_prefix;
  const update = useMutation(updateParticipantMutation(participant.competition_id, participant.id));
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(String(participant.reference));
  const reference = parseReference(prefix, text);
  const tried = update.variables?.reference;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);

        if (!next) {
          setText(String(participant.reference));
          update.reset();
        }
      }}
    >
      <DialogTrigger>Change number</DialogTrigger>
      <DialogBackdrop />
      <DialogContent>
        <DialogTitle>Change number</DialogTitle>
        <DialogDescription>
          Give {name} the number on their card or bib. New entries carry on from the highest number.
        </DialogDescription>
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();

            if (reference !== null) {
              update.mutate({ reference }, { onSuccess: () => setOpen(false) });
            }
          }}
        >
          <Field invalid={update.isError || (text.trim() !== "" && reference === null) ? true : undefined}>
            <FieldLabel>Participant number</FieldLabel>
            <InputGroup className="relative font-mono">
              {prefix && (
                <span className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                  {prefix}-
                </span>
              )}
              <Input
                autoFocus
                autoComplete="off"
                inputMode="numeric"
                required
                // The prefix sits over the input's start, one ch per character in this monospace font.
                style={prefix ? { paddingInlineStart: `calc(${prefix.length + 1}ch + 0.875rem)` } : undefined}
                value={text}
                onValueChange={(value) => {
                  setText(value);

                  if (update.isError) {
                    update.reset();
                  }
                }}
              />
            </InputGroup>
            {update.isError ? (
              <FieldError>
                {isApiError(update.error, "ReferenceTaken") && tried !== undefined
                  ? `Another participant has ${formatReference(format, tried)}.`
                  : "Couldn't change the number. Try again."}
              </FieldError>
            ) : text.trim() !== "" && reference === null ? (
              <FieldError>
                {prefix ? `Use a number, like ${prefix}-142 or 142.` : "Use a whole number, like 142."}
              </FieldError>
            ) : null}
          </Field>
          <Button
            type="submit"
            data-variant="solid"
            className="self-end"
            disabled={update.isPending || reference === null || reference === participant.reference}
          >
            Save
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TopicStatus({ at, closed, timeZone }: { at: string | undefined; closed: boolean; timeZone: string }) {
  if (at) {
    return (
      <span className="flex shrink-0 items-center gap-2">
        <span className="font-mono text-xs text-muted-foreground max-sm:hidden">
          {formatIn(new Date(at), timeZone)}
        </span>
        <span aria-hidden className="size-2 rounded-full bg-leaf" />
        Done
      </span>
    );
  }

  return (
    <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
      <span
        aria-hidden
        className={`size-2 rounded-full ${closed ? "bg-muted-foreground" : "border-[1.5px] border-muted-foreground"}`}
      />
      {closed ? "Missed" : "Not done"}
    </span>
  );
}
