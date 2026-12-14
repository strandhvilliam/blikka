import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import { ClassesQuery } from "@/api/classes.ts";
import { trustedJson } from "@/api/client.ts";
import { CompetitionQuery } from "@/api/competitions.ts";
import { DivisionsQuery } from "@/api/divisions.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { CreateRoundsBatch, type RoundBatchItem, RoundsQuery } from "@/api/rounds.ts";
import { TopicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.ts";
import { Counter } from "@/components/Counter.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { IconSparkles, IconTrophy } from "@/components/icons.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RoundStateBadge } from "@/components/RoundStateBadge.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { toastError, toastSuccess } from "@/components/ui/toast.ts";
import { whileAnyOpen } from "@/lib/live.ts";
import { NowShared } from "@/lib/now.ts";
import { describeRules, poolLabel, voterLabels } from "@/lib/rounds.ts";
import { AppRoute } from "@/routes/routes.ts";
import { NewRound } from "./NewRound.ts";
import { buildJudgingPresets, type JudgingPreset } from "./presets.logic.ts";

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

const RefreshRounds = Command.make(
  "judging/RefreshRounds",
  { args: { competitionId: Schema.String } },
  ({ competitionId }) => RoundsQuery.invalidate({ competitionId }),
);

const RefreshJudgingPage = Command.make(
  "judging/RefreshJudgingPage",
  { args: { organizationId: Schema.String, competitionId: Schema.String } },
  ({ organizationId, competitionId }) =>
    Effect.all(
      [
        OrganizationQuery.invalidate({ id: organizationId }),
        CompetitionQuery.invalidate({ id: competitionId }),
        RoundsQuery.invalidate({ competitionId }),
        TopicsQuery.invalidate({ competitionId }),
        ClassesQuery.invalidate({ competitionId }),
        DivisionsQuery.invalidate({ competitionId }),
      ],
      { discard: true },
    ),
);

const JudgingPageProps = Schema.Struct({
  organizationId: Schema.String,
  competitionId: Schema.String,
});

const JudgingPageModel = Schema.Struct({
  presetsOpen: Schema.Boolean,
});

const JudgingPageMessage = UiSchema.TaggedEnum({
  SetPresetsOpen: { open: Schema.Boolean },
  AppliedPreset: { rounds: trustedJson<ReadonlyArray<RoundBatchItem>>() },
  SucceededBatch: { count: Schema.Number },
  FailedBatch: {},
  PolledRounds: {},
  RetriedQueries: {},
});

const PresetList = <M>(
  h: Html.H<M>,
  opts: {
    readonly presets: ReadonlyArray<JudgingPreset>;
    readonly pending: boolean;
    readonly onApply: (preset: JudgingPreset) => M;
  },
) =>
  h.div.class("grid gap-3").children(
    ...opts.presets.map((preset) =>
      h.div
        .key(preset.id)
        .class(
          "flex flex-col justify-between gap-4 rounded-xl border border-border bg-page/60 p-4 sm:flex-row sm:items-center",
        )
        .children(
          h.div
            .class("flex min-w-0 flex-col gap-1")
            .children(
              h.div
                .class("flex flex-wrap items-center gap-2")
                .children(
                  h.span.class("font-medium").children(preset.title),
                  preset.recommended
                    ? h.span
                        .class(
                          "rounded-full bg-foreground px-2 py-0.5 font-mono text-[10px] font-medium text-background uppercase",
                        )
                        .children("Suggested")
                    : null,
                ),
              h.p.class("text-sm text-muted-foreground").children(preset.description),
              h.p
                .class("font-mono text-xs text-muted-foreground")
                .children(
                  countBreakdown(preset),
                  preset.skippedCount > 0 ? ` · ${preset.skippedCount} already set up` : null,
                ),
            ),
          UiButton(h, {
            variant: preset.recommended ? "solid" : undefined,
            class: "shrink-0 self-start sm:self-center",
            disabled: opts.pending || preset.rounds.length === 0,
            pending: opts.pending,
            onClick: opts.onApply(preset),
            children: `Create ${preset.rounds.length} ${preset.rounds.length === 1 ? "round" : "rounds"}`,
          }),
        ),
    ),
  );

export const JudgingPage = Html.component({
  name: "JudgingPage",
  props: JudgingPageProps,
  model: JudgingPageModel,
  message: JudgingPageMessage,
  queries: {
    organization: { query: OrganizationQuery, args: ({ props }) => ({ id: props.organizationId }) },
    competition: { query: CompetitionQuery, args: ({ props }) => ({ id: props.competitionId }) },
    rounds: { query: RoundsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    topics: { query: TopicsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    classes: { query: ClassesQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    divisions: { query: DivisionsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
  },
  reads: { now: NowShared },
}).make({
  init: () => ({ presetsOpen: false }),
  update: {
    SetPresetsOpen: ($, { open }) => $.evolve({ presetsOpen: open }),
    AppliedPreset: ($, { rounds }) =>
      $.run(
        CreateRoundsBatch.make({
          competitionId: $.props.competitionId,
          rounds,
        }).pipe(
          Command.match({
            onSuccess: (created) => JudgingPageMessage.SucceededBatch({ count: created.items.length }),
            onFailure: () => JudgingPageMessage.FailedBatch(),
          }),
        ),
      ),
    SucceededBatch: ($, { count }) =>
      $.evolve({ presetsOpen: false }).run(
        toastSuccess(`Created ${count} ${count === 1 ? "draft round" : "draft rounds"}.`),
      ),
    FailedBatch: ($) => $.run(toastError("Couldn't create the rounds. Try again.")),
    PolledRounds: ($) => $.run(RefreshRounds.make({ competitionId: $.props.competitionId }).pipe(Command.asNoop)),
    RetriedQueries: ($) =>
      $.run(
        RefreshJudgingPage.make({
          organizationId: $.props.organizationId,
          competitionId: $.props.competitionId,
        }).pipe(Command.asNoop),
      ),
  },
  subscriptions: ({ props, queries }) => {
    const interval = AsyncResult.isSuccess(queries.rounds) ? whileAnyOpen(queries.rounds.value) : undefined;

    return interval !== undefined
      ? [
          Subscription.make("poll-rounds", props.competitionId, () =>
            Stream.tick(interval).pipe(Stream.as(JudgingPageMessage.PolledRounds())),
          ),
        ]
      : [];
  },
  view: (h, model) => {
    const { organization, competition, rounds, topics, classes, divisions } = h.queries;

    if (
      AsyncResult.isFailure(organization) ||
      AsyncResult.isFailure(competition) ||
      AsyncResult.isFailure(rounds) ||
      AsyncResult.isFailure(topics) ||
      AsyncResult.isFailure(classes) ||
      AsyncResult.isFailure(divisions)
    ) {
      return RouteError(h, JudgingPageMessage.RetriedQueries());
    }

    if (
      !AsyncResult.isSuccess(organization) ||
      !AsyncResult.isSuccess(competition) ||
      !AsyncResult.isSuccess(rounds) ||
      !AsyncResult.isSuccess(topics) ||
      !AsyncResult.isSuccess(classes) ||
      !AsyncResult.isSuccess(divisions)
    ) {
      return RoutePending(h);
    }

    const canWrite = organization.value.permissions.includes("judging:write");
    const competitionData = competition.value;
    const roundsData = rounds.value;
    const topicsData = topics.value;
    const classesData = classes.value;
    const divisionsData = divisions.value;
    const presets = buildJudgingPresets({ topics: topicsData, classes: classesData, rounds: roundsData });
    const actionablePresets = presets.filter((preset) => preset.rounds.length > 0);
    const pendingBatch = h.isRunning(CreateRoundsBatch);
    const now = h.reads.now;

    return h.div.style({ display: "contents" }).children(
      PageHeader(h, {
        title: "Judging",
        count: roundsData.length,
        description: "Rounds where a jury or the participants vote on the photos or series.",
        actions: canWrite
          ? [
              roundsData.length > 0 && actionablePresets.length > 0
                ? h.div.style({ display: "contents" }).children(
                    UiButton(h, {
                      onClick: JudgingPageMessage.SetPresetsOpen({ open: true }),
                      children: [IconSparkles(h), "Presets"],
                    }),
                    FormDialogView(h, {
                      key: "presets-dialog",
                      open: model.presetsOpen,
                      onOpenChange: (open) => JudgingPageMessage.SetPresetsOpen({ open }),
                      title: "Judging presets",
                      description:
                        "Create a ready-made set of draft rounds from your topics and classes. Existing matching rounds are skipped.",
                      class: "max-w-lg",
                      children: PresetList(h, {
                        presets: actionablePresets,
                        pending: pendingBatch,
                        onApply: (preset) => JudgingPageMessage.AppliedPreset({ rounds: preset.rounds }),
                      }),
                    }),
                  )
                : null,
              NewRound(h, {
                key: "new-round",
                props: {
                  competition: competitionData,
                  topics: topicsData,
                  classes: classesData,
                  divisions: divisionsData,
                },
              }),
            ]
          : undefined,
      }),
      Card(h, {
        class: "overflow-hidden",
        children:
          roundsData.length === 0
            ? canWrite && actionablePresets.length > 0
              ? h.div.class("flex flex-col gap-5 p-6").children(
                  h.div
                    .class("flex flex-col gap-1")
                    .children(
                      h.h2.class("text-base font-semibold").children("Start with a preset"),
                      h.p
                        .class("text-sm text-muted-foreground")
                        .children(
                          "Create draft rounds tailored to this event in one click, or build a custom round above.",
                        ),
                    ),
                  PresetList(h, {
                    presets: actionablePresets,
                    pending: pendingBatch,
                    onApply: (preset) => JudgingPageMessage.AppliedPreset({ rounds: preset.rounds }),
                  }),
                )
              : EmptyState(h, {
                  icon: IconTrophy,
                  title: "No rounds yet",
                  description: "A round lets a jury rate or shortlist photos and series, or lets participants vote.",
                })
            : h.table.class("w-full text-sm").children(
                h.thead
                  .class("border-b border-border bg-page text-xs text-muted-foreground")
                  .children(
                    h.tr.children(
                      h.th.class("h-9 px-5 text-start font-medium").children("Round"),
                      h.th.class("px-3 text-start font-medium max-md:hidden").children("Entries"),
                      h.th.class("px-3 text-start font-medium max-sm:hidden").children("Voters"),
                      h.th.class("w-20 px-3 text-end font-medium").children("Voted"),
                      h.th.class("w-28 px-5 text-end font-medium").children("State"),
                    ),
                  ),
                h.tbody.children(
                  ...roundsData.map((round) =>
                    h.tr
                      .key(round.id)
                      .class(
                        "relative transform-gpu border-b border-border last:border-0 hover:bg-muted/40 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-ring",
                      )
                      .children(
                        h.td.class("h-12 px-5").children(
                          h.a
                            .attr(
                              "href",
                              AppRoute.EventJudgingRound.href({
                                params: {
                                  organizationId: competitionData.organization_id,
                                  competitionId: competitionData.id,
                                  roundId: round.id,
                                },
                              }),
                            )
                            .class("font-medium no-underline outline-none wrap-anywhere after:absolute after:inset-0")
                            .children(round.name),
                          h.p.class("text-xs text-muted-foreground").children(describeRules(round.rules)),
                        ),
                        h.td.class("px-3 text-muted-foreground max-md:hidden").children(
                          poolLabel(round, {
                            topics: topicsData,
                            classes: classesData,
                            divisions: divisionsData,
                            rounds: roundsData,
                          }),
                        ),
                        h.td.class("px-3 text-muted-foreground max-sm:hidden").children(voterLabels[round.voters]),
                        h.td.class("px-3 text-end font-mono text-xs").children(Counter(h, round.voted)),
                        h.td.class("px-5 text-end").children(RoundStateBadge(h, round, now)),
                      ),
                  ),
                ),
              ),
      }),
    );
  },
});
