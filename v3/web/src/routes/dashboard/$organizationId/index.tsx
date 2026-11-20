import { IconCalendarEvent, IconPlus, IconSearch } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { type Competition, competitionsQuery } from "@/api/competitions.ts";
import { topicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { SearchField } from "@/components/SearchField.tsx";
import { type CompetitionStatus, byStatus, competitionStatus } from "@/lib/competitionStatus.ts";
import { formatWindow } from "@/lib/timeZone.ts";
import { topicWindow } from "@/lib/topicWindow.ts";

export const Route = createFileRoute("/dashboard/$organizationId/")({
  loader: async ({ context, params }) => {
    const competitions = await context.queryClient.ensureQueryData(competitionsQuery(params.organizationId));

    await Promise.all(
      competitions
        .filter((c) => ["Live", "Upcoming"].includes(competitionStatus(c)))
        .map((c) => context.queryClient.ensureQueryData(topicsQuery(c.id))),
    );
  },
  component: Dashboard,
});

function Dashboard() {
  const { organization } = Route.useRouteContext();
  const { data: competitions } = useSuspenseQuery(competitionsQuery(organization.id));
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase();
  const shown = byStatus(competitions).filter((c) => c.name.toLocaleLowerCase().includes(query));
  const withStatus = (status: CompetitionStatus) => shown.filter((c) => competitionStatus(c) === status);

  const featured = shown.filter((c) => ["Live", "Upcoming"].includes(competitionStatus(c)));
  const drafts = withStatus("Draft");

  const endedByYear = Map.groupBy(withStatus("Ended"), (c) =>
    new Intl.DateTimeFormat("en", { year: "numeric", timeZone: c.time_zone }).format(new Date(c.closes_at!)),
  );

  const groups = [
    ...(drafts.length > 0 ? [{ title: "Drafts", year: undefined, competitions: drafts }] : []),
    ...[...endedByYear].map(([year, competitions]) => ({ title: year, year, competitions })),
  ];

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-6 md:px-8">
      <PageHeader title="Events" description={`Competitions, photo walks and exhibitions run by ${organization.name}.`}>
        {organization.permissions.includes("competitions:write") && (
          <Button
            data-variant="solid"
            className="rounded-full ps-3 pe-3.5 no-underline"
            render={<Link to="/dashboard/$organizationId/events/new" params={{ organizationId: organization.id }} />}
          >
            <IconPlus aria-hidden />
            New event
          </Button>
        )}
      </PageHeader>

      {competitions.length === 0 ? (
        <Card>
          <EmptyState
            icon={IconCalendarEvent}
            title="No events yet"
            description="Competitions, photo walks and exhibitions you create show up here."
          />
        </Card>
      ) : (
        <>
          <SearchField label="Find an event" value={search} onChange={setSearch} className="-mb-2 sm:max-w-xs" />

          {shown.length === 0 && (
            <Card>
              <EmptyState icon={IconSearch} title="No events match" description="Try another name.">
                <Button onClick={() => setSearch("")}>Clear search</Button>
              </EmptyState>
            </Card>
          )}

          {featured.length > 0 && <Featured competitions={featured} />}

          {groups.length > 0 && (
            <Card className="overflow-hidden">
              {groups.map((group) => (
                <section key={group.title} className="border-t border-border first:border-t-0">
                  <h2
                    className={`flex h-8 items-center border-b border-border bg-page px-4 text-xs font-medium text-muted-foreground ${group.year ? "font-mono" : ""}`}
                  >
                    {group.title}
                  </h2>
                  <Rows competitions={group.competitions} year={group.year} />
                </section>
              ))}
            </Card>
          )}
        </>
      )}
    </main>
  );
}

const focusRing =
  "has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-ring";

function EventLink({ competition, className = "" }: { competition: Competition; className?: string }) {
  return (
    <Link
      to="/dashboard/$organizationId/events/$competitionId"
      params={{ organizationId: competition.organization_id, competitionId: competition.id }}
      className={`no-underline outline-none after:absolute after:inset-0 ${className}`}
    >
      {competition.name}
    </Link>
  );
}

const fromNow = (iso: string) => formatDistanceToNow(new Date(iso), { addSuffix: true });

function Featured({ competitions }: { competitions: Competition[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {competitions.map((competition) => {
        const { opens_at, closes_at } = competition;
        const live = competitionStatus(competition) === "Live";
        const opens = opens_at ? `Opens ${fromNow(opens_at)}` : "Opens by hand";
        const closes = closes_at ? `Closes ${fromNow(closes_at)}` : "No deadline";

        return (
          <li key={competition.id}>
            <Card
              className={`relative flex flex-wrap items-center gap-x-6 gap-y-1 px-5 py-4 hover:bg-muted/40 ${focusRing}`}
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex min-w-0 items-center gap-2">
                  {live && <span aria-hidden data-live className="size-2 shrink-0 rounded-full bg-safelight" />}
                  <EventLink competition={competition} className="truncate font-medium" />
                </div>
                <p className="text-sm text-muted-foreground">
                  {live && <span className="sr-only">Live, </span>}
                  {live ? closes : opens}
                </p>
                <Roll competition={competition} live={live} />
              </div>
              {(opens_at || closes_at) && (
                <p className="font-mono text-xs whitespace-nowrap text-muted-foreground">
                  {formatWindow(opens_at, closes_at, competition.time_zone)}
                </p>
              )}
            </Card>
          </li>
        );
      })}
    </ul>
  );
}

const tickState = { closed: "done", open: "current", "not-open": undefined } as const;

function Roll({ competition, live }: { competition: Competition; live: boolean }) {
  const { data: topics } = useSuspenseQuery(topicsQuery(competition.id));
  // oxlint-disable-next-line react/purity -- display only, recomputed on each render
  const now = new Date();
  const states = topics.map((topic) => topicWindow(topic, competition, now).state);
  const open = states.filter((state) => state === "open").length;

  if (topics.length === 0) {
    return null;
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <span aria-hidden data-slot="setup-ticks">
        {topics.map((topic, index) => (
          <span key={topic.id} data-state={tickState[states[index]!]} />
        ))}
      </span>
      <span className="font-mono text-[0.6875rem] text-muted-foreground">
        {live ? `${open}/${topics.length} OPEN` : `${topics.length} ${topics.length === 1 ? "TOPIC" : "TOPICS"}`}
      </span>
    </div>
  );
}

function Rows({ competitions, year }: { competitions: Competition[]; year?: string }) {
  return (
    <ul>
      {competitions.map((competition) => (
        <li
          key={competition.id}
          className={`relative flex min-h-11 items-center gap-4 border-b border-border px-4 py-2 text-sm last:border-0 hover:bg-muted/40 ${focusRing}`}
        >
          <EventLink competition={competition} className="min-w-0 flex-1 truncate" />
          <span
            className={`shrink-0 whitespace-nowrap text-muted-foreground ${competition.opens_at || competition.closes_at ? "font-mono text-xs" : ""}`}
          >
            {formatWindow(competition.opens_at, competition.closes_at, competition.time_zone, year)}
          </span>
        </li>
      ))}
    </ul>
  );
}
