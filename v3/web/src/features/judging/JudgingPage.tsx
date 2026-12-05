import { IconSparkles, IconTrophy } from "@tabler/icons-react";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { DialogTrigger } from "@ui-sdk/react/dialog";
import { toast } from "@ui-sdk/react/toast";
import { classesQuery } from "@/api/classes.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { createRoundsBatchMutation, roundsQuery } from "@/api/rounds.ts";
import { topicsQuery } from "@/api/topics.ts";
import { useCompetition } from "@/api/useCompetition.ts";
import { useCan } from "@/api/useOrganization.ts";
import { Card } from "@/components/Card.tsx";
import { Counter } from "@/components/Counter.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { FormDialog } from "@/components/FormDialog.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { RoundStateBadge } from "@/components/RoundStateBadge.tsx";
import { whileAnyOpen } from "@/lib/live.ts";
import { describeRules, poolLabel, voterLabels } from "@/lib/rounds.ts";
import { NewRound } from "./NewRound.tsx";
import { type JudgingPreset, buildJudgingPresets } from "./presets.logic.ts";

const countBreakdown = (preset: JudgingPreset) => {
  const parts: Array<string> = [];

  if (preset.topicCount > 0) {
    parts.push(`${preset.topicCount} ${preset.topicCount === 1 ? "topic round" : "topic rounds"}`);
  }

  if (preset.seriesCount > 0) {
    parts.push(`${preset.seriesCount} ${preset.seriesCount === 1 ? "series round" : "series rounds"}`);
  }

  return parts.join(" · ");
};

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
  const createBatch = useMutation(createRoundsBatchMutation(competition.id));
  const [presetsOpen, setPresetsOpen] = useState(false);

  const presets = buildJudgingPresets({ topics, classes, rounds });
  const actionablePresets = presets.filter((preset) => preset.rounds.length > 0);

  const applyPreset = (preset: JudgingPreset) => {
    createBatch.mutate(preset.rounds, {
      onSuccess: (created) => {
        setPresetsOpen(false);
        toast.success(
          `Created ${created.items.length} ${created.items.length === 1 ? "draft round" : "draft rounds"}.`,
        );
      },
      onError: () => toast.error("Couldn't create the rounds. Try again."),
    });
  };

  return (
    <>
      <PageHeader
        title="Judging"
        count={rounds.length}
        description="Rounds where a jury or the participants vote on the photos or series."
      >
        {canWrite && rounds.length > 0 && actionablePresets.length > 0 && (
          <FormDialog
            open={presetsOpen}
            onOpenChange={setPresetsOpen}
            trigger={
              <DialogTrigger>
                <IconSparkles aria-hidden />
                Presets
              </DialogTrigger>
            }
            title="Judging presets"
            description="Create a ready-made set of draft rounds from your topics and classes. Existing matching rounds are skipped."
            className="max-w-lg"
          >
            <PresetList presets={actionablePresets} pending={createBatch.isPending} onApply={applyPreset} />
          </FormDialog>
        )}
        {canWrite && <NewRound competition={competition} topics={topics} classes={classes} divisions={divisions} />}
      </PageHeader>
      <Card className="overflow-hidden">
        {rounds.length === 0 ? (
          canWrite && actionablePresets.length > 0 ? (
            <div className="flex flex-col gap-5 p-6">
              <div className="flex flex-col gap-1">
                <h2 className="text-base font-semibold">Start with a preset</h2>
                <p className="text-sm text-muted-foreground">
                  Create draft rounds tailored to this event in one click, or build a custom round above.
                </p>
              </div>
              <PresetList presets={actionablePresets} pending={createBatch.isPending} onApply={applyPreset} />
            </div>
          ) : (
            <EmptyState
              icon={IconTrophy}
              title="No rounds yet"
              description="A round lets a jury rate or shortlist photos and series, or lets participants vote."
            />
          )
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-page text-xs text-muted-foreground">
              <tr>
                <th className="h-9 px-5 text-start font-medium">Round</th>
                <th className="px-3 text-start font-medium max-md:hidden">Entries</th>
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

function PresetList({
  presets,
  pending,
  onApply,
}: {
  presets: ReadonlyArray<JudgingPreset>;
  pending: boolean;
  onApply: (preset: JudgingPreset) => void;
}) {
  return (
    <div className="grid gap-3">
      {presets.map((preset) => (
        <div
          key={preset.id}
          className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-page/60 p-4 sm:flex-row sm:items-center"
        >
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{preset.title}</span>
              {preset.recommended && (
                <span className="rounded-full bg-foreground px-2 py-0.5 font-mono text-[10px] font-medium text-background uppercase">
                  Suggested
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground">{preset.description}</p>
            <p className="font-mono text-xs text-muted-foreground">
              {countBreakdown(preset)}
              {preset.skippedCount > 0 && ` · ${preset.skippedCount} already set up`}
            </p>
          </div>
          <Button
            data-variant={preset.recommended ? "solid" : undefined}
            className="shrink-0 self-start sm:self-center"
            disabled={pending || preset.rounds.length === 0}
            onClick={() => onApply(preset)}
          >
            Create {preset.rounds.length} {preset.rounds.length === 1 ? "round" : "rounds"}
          </Button>
        </div>
      ))}
    </div>
  );
}
