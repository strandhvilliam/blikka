import { IconSearch, IconUsers } from "@tabler/icons-react";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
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
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { classesQuery } from "@/api/classes.ts";
import { isApiError } from "@/api/client.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { createParticipantMutation, participantsQuery } from "@/api/participants.ts";
import { topicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { ReferenceInput } from "@/components/ReferenceInput.tsx";
import { SearchField } from "@/components/SearchField.tsx";
import { formatReference, parseReference } from "@/lib/reference.ts";
import { formatIn } from "@/lib/timeZone.ts";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/participants")({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(participantsQuery(params.competitionId)),
      context.queryClient.ensureQueryData(topicsQuery(params.competitionId)),
      context.queryClient.ensureQueryData(classesQuery(params.competitionId)),
      context.queryClient.ensureQueryData(divisionsQuery(params.competitionId)),
    ]),
  component: Participants,
});

function Participants() {
  const { competition, organization } = Route.useRouteContext();
  const canWrite = organization.permissions.includes("participants:write");
  const { data: participants } = useSuspenseQuery(participantsQuery(competition.id));
  const { data: topics } = useSuspenseQuery(topicsQuery(competition.id));
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const classOf = new Map(classes.map((entry) => [entry.id, entry]));
  const { data: divisions } = useSuspenseQuery(divisionsQuery(competition.id));
  const divisionOf = new Map(divisions.map((entry) => [entry.id, entry.name]));
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase();
  const reference = parseReference(competition.reference_prefix, search);

  const shown = participants.filter(
    (participant) =>
      participant.name.toLocaleLowerCase().includes(query) ||
      participant.email.toLocaleLowerCase().includes(query) ||
      participant.reference === reference,
  );

  const topicCount = (classId: string | null) => {
    const entry = classId && classOf.get(classId);

    return entry ? Math.min(entry.topic_count, topics.length - entry.first_position + 1) : topics.length;
  };

  return (
    <>
      <PageHeader
        title={
          <>
            Participants
            {participants.length > 0 && (
              <span className="ms-2 align-[0.125rem] font-mono text-sm font-normal text-muted-foreground">
                {participants.length}
              </span>
            )}
          </>
        }
        description="Everyone who has registered, as a guest or with an account, and anyone you added before the event."
      >
        {canWrite && <AddParticipant competition={competition} classes={classes} divisions={divisions} />}
      </PageHeader>
      {participants.length > 0 && (
        <SearchField
          label="Find by name, email or number"
          value={search}
          onChange={setSearch}
          className="sm:max-w-sm"
        />
      )}
      <Card className="overflow-hidden">
        {participants.length === 0 ? (
          <EmptyState
            icon={IconUsers}
            title="No one has registered yet"
            description={
              competition.published_at
                ? "Participants show up here as they register. Share the event page to get them in."
                : "Publish the event in Settings to let participants register."
            }
          />
        ) : shown.length === 0 ? (
          <EmptyState icon={IconSearch} title="No one matches" description="Try another name, email or number." />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-page text-xs text-muted-foreground">
              <tr>
                <th className="h-9 w-24 ps-5 text-start font-medium">No.</th>
                <th className="px-3 text-start font-medium">Name</th>
                <th className="px-3 text-start font-medium max-md:hidden">Email</th>
                {classes.length > 0 && <th className="px-3 text-start font-medium max-sm:hidden">Class</th>}
                {divisions.length > 0 && <th className="px-3 text-start font-medium max-sm:hidden">Division</th>}
                <th className="w-28 px-3 text-start font-medium max-sm:hidden">Registered as</th>
                <th className="w-20 px-3 text-end font-medium">Done</th>
                <th className="w-48 px-5 text-end font-medium max-sm:hidden">Registered</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((participant) => (
                <tr
                  key={participant.id}
                  className="relative border-b border-border last:border-0 hover:bg-muted/40 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-ring"
                >
                  <td className="h-11 ps-5 font-mono text-xs text-muted-foreground">
                    {formatReference(competition, participant.reference)}
                  </td>
                  <td className="px-3 font-medium wrap-anywhere">
                    <Link
                      to="/dashboard/$organizationId/events/$competitionId/participants/$participantId"
                      params={{
                        organizationId: competition.organization_id,
                        competitionId: competition.id,
                        participantId: participant.id,
                      }}
                      className="no-underline outline-none after:absolute after:inset-0"
                    >
                      {participant.name || participant.email}
                    </Link>
                  </td>
                  <td className="px-3 wrap-anywhere text-muted-foreground max-md:hidden">{participant.email}</td>
                  {classes.length > 0 && (
                    <td className="px-3 wrap-anywhere max-sm:hidden">
                      {(participant.class_id && classOf.get(participant.class_id)?.name) ?? "None"}
                    </td>
                  )}
                  {divisions.length > 0 && (
                    <td className="px-3 wrap-anywhere max-sm:hidden">
                      {(participant.division_id && divisionOf.get(participant.division_id)) ?? "None"}
                    </td>
                  )}
                  <td className="px-3 max-sm:hidden">
                    {participant.registered_at ? (
                      <span
                        className={`inline-flex rounded-[7px] px-2 py-0.5 text-xs font-medium ${participant.signed_in ? "bg-muted" : "text-muted-foreground ring-1 ring-border ring-inset"}`}
                      >
                        {participant.signed_in ? "Account" : "Guest"}
                      </span>
                    ) : (
                      <span className="inline-flex rounded-[7px] px-2 py-0.5 text-xs font-medium whitespace-nowrap text-muted-foreground ring-1 ring-border ring-inset ring-dashed">
                        Not registered
                      </span>
                    )}
                  </td>
                  <td className="px-3 text-end font-mono text-xs whitespace-nowrap">
                    {participant.submissions}
                    <span className="text-muted-foreground">/{topicCount(participant.class_id)}</span>
                  </td>
                  <td className="px-5 text-end font-mono text-xs whitespace-nowrap text-muted-foreground max-sm:hidden">
                    {participant.registered_at
                      ? formatIn(new Date(participant.registered_at), competition.time_zone)
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}

const LATER = "later";

// Class or division for someone added in advance. Left open, they pick it when they register.
function GroupSelect({
  label,
  items,
  value,
  onValueChange,
}: {
  label: string;
  items: ReadonlyArray<{ id: string; name: string }>;
  value: string;
  onValueChange: (value: string) => void;
}) {
  const options = [
    { value: LATER, label: "They pick when they register" },
    ...items.map((item) => ({ value: item.id, label: item.name })),
  ];

  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select items={options} value={value} onValueChange={(next) => onValueChange(next ?? LATER)}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

const addError = (error: Error) => {
  if (isApiError(error, "AlreadyRegistered")) {
    return "Someone in this event already has that email.";
  }

  if (isApiError(error, "ReferenceTaken")) {
    return "Someone in this event already has that number.";
  }

  if (isApiError(error, "ReferenceRequired")) {
    return "Give them the number on their card.";
  }

  return "Couldn't add them. Try again.";
};

function AddParticipant({
  competition,
  classes,
  divisions,
}: {
  competition: ReturnType<typeof Route.useRouteContext>["competition"];
  classes: ReadonlyArray<{ id: string; name: string }>;
  divisions: ReadonlyArray<{ id: string; name: string }>;
}) {
  const create = useMutation(createParticipantMutation(competition.id));
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [number, setNumber] = useState("");
  const [classId, setClassId] = useState(LATER);
  const [divisionId, setDivisionId] = useState(LATER);
  const typed = competition.reference_mode === "typed";
  const reference = parseReference(competition.reference_prefix, number);

  const reset = () => {
    setName("");
    setEmail("");
    setNumber("");
    setClassId(LATER);
    setDivisionId(LATER);
    create.reset();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);

        if (!next) {
          reset();
        }
      }}
    >
      <DialogTrigger>Add participant</DialogTrigger>
      <DialogBackdrop />
      <DialogContent>
        <DialogTitle>Add participant</DialogTitle>
        <DialogDescription>
          For people who have a ticket or card before the event. They show as Not registered until they register with
          this email and number.
        </DialogDescription>
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate(
              {
                name: name.trim(),
                email: email.trim(),
                ...(reference !== null && { reference }),
                class_id: classId === LATER ? null : classId,
                division_id: divisionId === LATER ? null : divisionId,
              },
              { onSuccess: () => setOpen(false) },
            );
          }}
          onChange={() => create.isError && create.reset()}
        >
          <Field>
            <FieldLabel>Name</FieldLabel>
            <Input autoFocus autoComplete="off" required maxLength={100} value={name} onValueChange={setName} />
          </Field>
          <Field>
            <FieldLabel>Email</FieldLabel>
            <Input type="email" autoComplete="off" required maxLength={254} value={email} onValueChange={setEmail} />
          </Field>
          <Field invalid={number !== "" && reference === null ? true : undefined}>
            <FieldLabel>Participant number{typed ? "" : " (optional)"}</FieldLabel>
            <ReferenceInput
              prefix={competition.reference_prefix}
              value={number}
              onChange={setNumber}
              required={typed}
            />
            {number !== "" && reference === null ? (
              <FieldError>Numbers start at 1.</FieldError>
            ) : (
              <FieldDescription>
                {typed
                  ? "The number on the card or ticket you give them."
                  : "Leave it empty to give them the next one."}
              </FieldDescription>
            )}
          </Field>
          {classes.length > 0 && (
            <GroupSelect label="Class" items={classes} value={classId} onValueChange={setClassId} />
          )}
          {divisions.length > 0 && (
            <GroupSelect label="Division" items={divisions} value={divisionId} onValueChange={setDivisionId} />
          )}
          {create.isError && (
            <p role="alert" className="text-sm text-destructive">
              {addError(create.error)}
            </p>
          )}
          <Button
            type="submit"
            data-variant="solid"
            className="self-end"
            disabled={
              create.isPending ||
              !name.trim() ||
              !email.trim() ||
              (typed ? reference === null : number !== "" && reference === null)
            }
          >
            Add participant
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
