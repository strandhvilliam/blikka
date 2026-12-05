import { IconArrowLeft } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import type { ReactNode } from "react";
import { classesQuery } from "@/api/classes.ts";
import type { Competition } from "@/api/competitions.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { type Round, roundsQuery } from "@/api/rounds.ts";
import { topicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.tsx";
import { Counter } from "@/components/Counter.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { RoundStateBadge } from "@/components/RoundStateBadge.tsx";
import { whileOpen } from "@/lib/live.ts";
import { describeRules, poolLabel, roundState, voterLabels } from "@/lib/rounds.ts";
import { formatIn } from "@/lib/timeZone.ts";
import { useCompetition } from "@/api/useCompetition.ts";
import { useNow } from "@/lib/useNow.ts";
import { useCan } from "@/api/useOrganization.ts";
import { Results } from "./Results.tsx";
import { RoundActions } from "./RoundActions.tsx";
import { Voters } from "./Voters.tsx";

export function RoundPage() {
  const competition = useCompetition();
  const { roundId } = useParams({ from: "/dashboard/$organizationId/events/$competitionId/judging_/$roundId" });

  const { data: rounds } = useSuspenseQuery({
    ...roundsQuery(competition.id),
    refetchInterval: (query) => whileOpen(query.state.data?.find((r) => r.id === roundId)),
  });

  const { data: topics } = useSuspenseQuery(topicsQuery(competition.id));
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const { data: divisions } = useSuspenseQuery(divisionsQuery(competition.id));
  const round = rounds.find((r) => r.id === roundId);
  const canWrite = useCan("judging:write");
  const params = { organizationId: competition.organization_id, competitionId: competition.id };

  return (
    <div className="flex flex-col gap-6">
      <Link
        to="/dashboard/$organizationId/events/$competitionId/judging"
        params={params}
        className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground no-underline hover:text-foreground"
      >
        <IconArrowLeft aria-hidden className="size-4" />
        Judging
      </Link>
      {round && (
        <>
          <PageHeader
            title={
              <span className="flex flex-wrap items-center gap-3">
                {round.name}
                <RoundStateBadge round={round} />
              </span>
            }
          >
            {canWrite && <RoundActions round={round} competition={competition} />}
          </PageHeader>
          <Summary
            round={round}
            competition={competition}
            pool={poolLabel(round, { topics, classes, divisions, rounds })}
          />
          <Voters round={round} canWrite={canWrite} />
          <Results round={round} canWrite={canWrite} />
        </>
      )}
    </div>
  );
}

function Summary({ round, competition, pool }: { round: Round; competition: Competition; pool: string }) {
  const at = (iso: string) => formatIn(iso, competition.time_zone);
  const state = roundState(round, useNow());
  const isSeries = round.target === "series";

  return (
    <Card>
      <dl className="grid grid-cols-2 gap-x-8 gap-y-4 p-5 text-sm lg:grid-cols-4">
        <Detail label={isSeries ? "Series" : "Photos"}>
          {round.opens_at || round.source_round_id ? (
            <span className="font-mono text-base">{round.entries}</span>
          ) : (
            <span className="text-muted-foreground">Fixed when it opens</span>
          )}
        </Detail>
        <Detail label="Voted">
          <span className="font-mono text-base">
            <Counter value={round.voted} />
          </span>
        </Detail>
        <Detail label="Voters">{voterLabels[round.voters]}</Detail>
        <Detail label="Method">{describeRules(round.rules)}</Detail>
        <Detail label={isSeries ? "Series from" : "Photos from"} className="col-span-2">
          <span className="wrap-anywhere">{pool}</span>
        </Detail>
        <Detail label={state === "Closed" ? "Closed" : "Opened"} className="col-span-2">
          {state === "Draft" && <span className="text-muted-foreground">Not opened yet</span>}
          {state === "Open" && round.opens_at && (
            <span className="font-mono text-xs">
              {at(round.opens_at)}
              {round.closes_at && ` · CLOSES ${at(round.closes_at)}`}
            </span>
          )}
          {state === "Closed" && round.closes_at && (
            <span className="font-mono text-xs">
              {at(round.closes_at)}{" "}
              <span className="text-muted-foreground">
                ({formatDistanceToNow(new Date(round.closes_at), { addSuffix: true })})
              </span>
            </span>
          )}
        </Detail>
      </dl>
    </Card>
  );
}

function Detail({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
