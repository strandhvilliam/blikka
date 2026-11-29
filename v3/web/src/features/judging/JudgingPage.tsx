import { IconTrophy } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { classesQuery } from "@/api/classes.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { roundsQuery } from "@/api/rounds.ts";
import { topicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.tsx";
import { Counter } from "@/components/Counter.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { whileAnyOpen } from "@/lib/live.ts";
import { describeRules, poolLabel, voterLabels } from "@/lib/rounds.ts";
import { useCompetition } from "@/api/useCompetition.ts";
import { useCan } from "@/api/useOrganization.ts";
import { NewRound } from "./NewRound.tsx";
import { RoundStateBadge } from "@/components/RoundStateBadge.tsx";

export function JudgingPage() {
  const competition = useCompetition();

  const { data: rounds } = useSuspenseQuery({
    ...roundsQuery(competition.id),
    refetchInterval: (query) => whileAnyOpen(query.state.data),
  });

  const { data: topics } = useSuspenseQuery(topicsQuery(competition.id));
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const { data: divisions } = useSuspenseQuery(divisionsQuery(competition.id));
  const canWrite = useCan("judging:write");

  return (
    <>
      <PageHeader
        title="Judging"
        count={rounds.length}
        description="Rounds where a jury or the participants vote on the photos."
      >
        {canWrite && <NewRound competition={competition} topics={topics} classes={classes} divisions={divisions} />}
      </PageHeader>
      <Card className="overflow-hidden">
        {rounds.length === 0 ? (
          <EmptyState
            icon={IconTrophy}
            title="No rounds yet"
            description="A round lets a jury rate the photos or the participants pick their favorites."
          />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-page text-xs text-muted-foreground">
              <tr>
                <th className="h-9 px-5 text-start font-medium">Round</th>
                <th className="px-3 text-start font-medium max-md:hidden">Photos</th>
                <th className="px-3 text-start font-medium max-sm:hidden">Voters</th>
                <th className="w-20 px-3 text-end font-medium">Voted</th>
                <th className="w-28 px-5 text-end font-medium">State</th>
              </tr>
            </thead>
            <tbody>
              {rounds.map((round) => (
                <tr
                  key={round.id}
                  className="relative transform-gpu border-b border-border last:border-0 hover:bg-muted/40 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-ring"
                >
                  <td className="h-12 px-5">
                    <Link
                      to="/dashboard/$organizationId/events/$competitionId/judging/$roundId"
                      params={{
                        organizationId: competition.organization_id,
                        competitionId: competition.id,
                        roundId: round.id,
                      }}
                      className="font-medium no-underline outline-none wrap-anywhere after:absolute after:inset-0"
                    >
                      {round.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">{describeRules(round.rules)}</p>
                  </td>
                  <td className="px-3 text-muted-foreground max-md:hidden">
                    {poolLabel(round, { topics, classes, divisions, rounds })}
                  </td>
                  <td className="px-3 text-muted-foreground max-sm:hidden">{voterLabels[round.voters]}</td>
                  <td className="px-3 text-end font-mono text-xs">
                    <Counter value={round.voted} />
                  </td>
                  <td className="px-5 text-end">
                    <RoundStateBadge round={round} />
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
