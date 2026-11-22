import { IconSearch, IconUsers } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { classesQuery } from "@/api/classes.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { participantsQuery } from "@/api/participants.ts";
import { topicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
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
  const { competition } = Route.useRouteContext();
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
        description="Everyone who has entered, as a guest or with an account."
      />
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
            title="No one has entered yet"
            description={
              competition.published_at
                ? "Participants show up here as they enter. Share the entry page to get them in."
                : "Publish the event in Settings to let participants enter."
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
                <th className="w-28 px-3 text-start font-medium max-sm:hidden">Entered as</th>
                <th className="w-20 px-3 text-end font-medium">Done</th>
                <th className="w-48 px-5 text-end font-medium max-sm:hidden">Entered</th>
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
                    <span
                      className={`inline-flex rounded-[7px] px-2 py-0.5 text-xs font-medium ${participant.signed_in ? "bg-muted" : "text-muted-foreground ring-1 ring-border ring-inset"}`}
                    >
                      {participant.signed_in ? "Account" : "Guest"}
                    </span>
                  </td>
                  <td className="px-3 text-end font-mono text-xs whitespace-nowrap">
                    {participant.submissions}
                    <span className="text-muted-foreground">/{topicCount(participant.class_id)}</span>
                  </td>
                  <td className="px-5 text-end font-mono text-xs whitespace-nowrap text-muted-foreground max-sm:hidden">
                    {formatIn(new Date(participant.created_at), competition.time_zone)}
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
