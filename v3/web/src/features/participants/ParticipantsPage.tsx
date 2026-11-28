import { IconChevronLeft, IconChevronRight, IconSearch, IconUsers } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Pagination,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
} from "@ui-sdk/react/pagination";
import { classesQuery } from "@/api/classes.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { PAGE_SIZE, type ParticipantSearch, participantsQuery } from "@/api/participants.ts";
import { topicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { SearchField } from "@/components/SearchField.tsx";
import { competitionStatus } from "@/lib/competitionStatus.ts";
import { whileLive } from "@/lib/live.ts";
import { participantStates } from "@/lib/participantState.ts";
import { useCompetition } from "@/lib/useCompetition.ts";
import { useNow } from "@/lib/useNow.ts";
import { useCan } from "@/lib/useOrganization.ts";
import { AddParticipant } from "./AddParticipant.tsx";
import { ALL, GroupFilter, StatusFilter } from "./ParticipantFilters.tsx";
import { ParticipantsTable } from "./ParticipantsTable.tsx";
import { clock } from "./time.ts";

const route = getRouteApi("/dashboard/$organizationId/events/$competitionId/participants");

export function ParticipantsPage() {
  const competition = useCompetition();
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const canWrite = useCan("participants:write");
  const refetchInterval = whileLive(competition);

  const { data: list, dataUpdatedAt } = useSuspenseQuery({
    ...participantsQuery(competition.id, search),
    refetchInterval,
  });

  const { data: topics } = useSuspenseQuery(topicsQuery(competition.id));
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const { data: divisions } = useSuspenseQuery(divisionsQuery(competition.id));
  const [typed, setTyped] = useState(search.query ?? "");
  const now = useNow();
  const page = search.page ?? 1;

  const update = (patch: Partial<ParticipantSearch>) =>
    navigate({ search: (previous) => ({ ...previous, page: undefined, ...patch }), replace: true });

  useEffect(() => {
    const query = typed.trim() === "" ? undefined : typed;

    if (query === search.query) {
      return;
    }

    const timeout = setTimeout(
      () => navigate({ search: (previous) => ({ ...previous, page: undefined, query }), replace: true }),
      250,
    );

    return () => clearTimeout(timeout);
  }, [typed, search.query, navigate]);

  // The status counts follow the class and division picked, so they answer "how many juniors have finished".
  const inGroups = Object.values(list.statuses).reduce((sum, count) => sum + count, 0);
  const empty = inGroups === 0 && !search.class_id && !search.division_id;
  const { total_count: total, max_page: pages } = list.pagination;
  const first = (page - 1) * PAGE_SIZE;

  return (
    <>
      <PageHeader title="Participants" count={inGroups}>
        {canWrite && <AddParticipant competition={competition} classes={classes} divisions={divisions} />}
      </PageHeader>
      {!empty && (
        <div className="flex flex-wrap items-center gap-2">
          <SearchField
            label="Find by number, name or email"
            value={typed}
            onChange={setTyped}
            shortcut="/"
            className="flex-1 basis-full sm:basis-64"
          />
          <StatusFilter
            options={[
              { value: ALL, label: "All statuses", count: inGroups },
              ...participantStates
                // Only events that add people in advance have anyone waiting to register.
                .filter(
                  (state) =>
                    state.value !== "not_registered" ||
                    list.statuses.not_registered > 0 ||
                    search.status === "not_registered",
                )
                .map((state) => ({ ...state, count: list.statuses[state.value] })),
            ]}
            value={search.status ?? ALL}
            onValueChange={(status) => update({ status })}
          />
          {classes.length > 0 && (
            <GroupFilter
              label="Class"
              all="All classes"
              none="No class"
              items={classes}
              value={search.class_id ?? ALL}
              onValueChange={(classId) => update({ class_id: classId })}
            />
          )}
          {divisions.length > 0 && (
            <GroupFilter
              label="Division"
              all="All divisions"
              none="No division"
              items={divisions}
              value={search.division_id ?? ALL}
              onValueChange={(divisionId) => update({ division_id: divisionId })}
            />
          )}
          {refetchInterval && (
            <span className="ms-auto shrink-0 ps-2 text-xs text-muted-foreground max-sm:hidden">
              Updated{" "}
              <time dateTime={new Date(dataUpdatedAt).toISOString()}>
                {clock(new Date(dataUpdatedAt), competition.time_zone)}
              </time>
            </span>
          )}
        </div>
      )}
      <Card className="overflow-hidden">
        {empty ? (
          <EmptyState
            icon={IconUsers}
            title="No one has registered yet"
            description={
              competition.published_at
                ? "Participants show up here as they register. Share the event page to get them in."
                : "Publish the event in Settings to let participants register."
            }
          />
        ) : list.items.length === 0 ? (
          <EmptyState icon={IconSearch} title="No one matches" description="Try another number, name or filter." />
        ) : (
          <ParticipantsTable
            participants={list.items}
            first={first}
            total={total}
            competition={competition}
            topics={topics}
            classes={classes}
            divisions={divisions}
            sorting={search.sorting ?? "reference"}
            onSort={(next) => update({ sorting: next === "reference" ? undefined : next })}
            live={competitionStatus(competition) === "Live"}
            now={now}
          />
        )}
      </Card>
      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-xs text-muted-foreground tabular-nums">
            {first + 1}–{Math.min(first + PAGE_SIZE, total)} of {total}
          </p>
          {pages > 1 && (
            <Pages
              count={pages}
              page={page}
              onPageChange={(next) =>
                navigate({ search: (previous) => ({ ...previous, page: next === 1 ? undefined : next }) })
              }
            />
          )}
        </div>
      )}
    </>
  );
}

function Pages({ count, page, onPageChange }: { count: number; page: number; onPageChange: (page: number) => void }) {
  return (
    <Pagination aria-label="Pages" pageCount={count} page={page} onPageChange={onPageChange}>
      <PaginationList className="flex items-center gap-1">
        {({ items }) => (
          <>
            <PaginationItem>
              <PaginationPrevious data-variant="ghost" className="size-8 p-0">
                <IconChevronLeft aria-hidden className="size-4" />
                <span className="sr-only">Previous page</span>
              </PaginationPrevious>
            </PaginationItem>
            {items.map((item) => (
              <PaginationItem key={item}>
                {item === "ellipsis-start" || item === "ellipsis-end" ? (
                  <PaginationEllipsis className="px-1 text-muted-foreground" />
                ) : (
                  <PaginationLink data-variant="ghost" page={item} className="h-8 min-w-8 px-2 font-mono text-xs" />
                )}
              </PaginationItem>
            ))}
            <PaginationItem>
              <PaginationNext data-variant="ghost" className="size-8 p-0">
                <span className="sr-only">Next page</span>
                <IconChevronRight aria-hidden className="size-4" />
              </PaginationNext>
            </PaginationItem>
          </>
        )}
      </PaginationList>
    </Pagination>
  );
}
