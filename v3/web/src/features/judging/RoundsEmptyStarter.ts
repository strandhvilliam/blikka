import type * as Html from "effect/ui/html/Html";
import { Menu } from "effect/ui/kit";
import { IconAdjustmentsHorizontal, IconDots, IconPlus, IconSparkles, IconUsers } from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { plural } from "@/lib/format.ts";

type ExampleRound = {
  readonly id: string;
  readonly name: string;
  readonly done: number;
  readonly total: number;
  readonly state: "Closed" | "Open" | "Draft";
};

const EXAMPLE_ROUNDS: ReadonlyArray<ExampleRound> = [
  { id: "ex-1", name: "01. Morning light", done: 3, total: 3, state: "Closed" },
  { id: "ex-2", name: "24h series", done: 2, total: 3, state: "Open" },
  { id: "ex-3", name: "02. Quiet corner", done: 1, total: 3, state: "Open" },
  { id: "ex-4", name: "12h series", done: 0, total: 3, state: "Draft" },
];

const ExampleProgress = <M>(h: Html.H<M>, done: number, total: number) => {
  const fillClass = done >= total ? "bg-leaf/70" : "bg-foreground/45";

  return h.div
    .class("flex items-center gap-2")
    .children(
      h.ol
        .class("flex w-10 shrink-0 items-center gap-0.5")
        .children(
          ...Array.from({ length: total }, (_, index) =>
            h.li
              .key(`ex-seg-${index}`)
              .class(`h-1 flex-1 rounded-full ${index < done ? fillClass : "bg-foreground/10"}`),
          ),
        ),
      h.span
        .class("w-6 text-right font-mono text-[10px] text-muted-foreground/80 tabular-nums")
        .children(`${done}/${total}`),
    );
};

export const RoundsEmptyStarter = <M>(
  h: Html.H<M>,
  opts: {
    readonly topicCount: number;
    readonly jurorsCount: number;
    readonly canWrite: boolean;
    readonly batchCreating: boolean;
    readonly moreMenuOpen: boolean;
    readonly onMoreMenuOpenChange: (open: boolean) => M;
    readonly onCreateTopicRounds: M;
    readonly onCreateCustomRound: M;
    readonly onStartParticipantVote: M;
  },
) => {
  const { topicCount, jurorsCount, canWrite, batchCreating, moreMenuOpen } = opts;
  const showBatchTopicCreate = topicCount >= 2;

  const moreItems: ReadonlyArray<{
    readonly value: "custom" | "participant";
    readonly label: string;
    readonly description: string;
  }> = [
    ...(showBatchTopicCreate
      ? [
          {
            value: "custom" as const,
            label: "New custom round",
            description: "Single topic, class series, or all photos",
          },
        ]
      : []),
    {
      value: "participant",
      label: "Start participant vote",
      description: "All participants vote on all photos",
    },
  ];

  const subtitle = showBatchTopicCreate
    ? jurorsCount > 0
      ? `Drafts ${topicCount} rounds set to Rank top 3. Photos shuffle blind and stay private until opened, ready for your ${plural(jurorsCount, "judge")}.`
      : `Drafts ${topicCount} rounds set to Rank top 3. Nothing goes live until opened, photos shuffle blind, and each judge shares one private link.`
    : jurorsCount > 0
      ? `Create a topic, class series, or full-event round. Photos shuffle blind and stay private until opened, ready for your ${plural(jurorsCount, "judge")}.`
      : "Create a topic, class series, or full-event round. Nothing goes live until opened, photos shuffle blind, and each judge shares one private link.";

  return h.div
    .class("flex flex-col items-center rounded-xl border border-border bg-card px-6 py-10 text-center")
    .children(
      // Miniature faded visual demo
      h.div
        .attr("aria-hidden", "true")
        .class(
          "relative mb-6 h-[148px] w-full max-w-[380px] overflow-hidden opacity-85 select-none [mask-image:linear-gradient(to_bottom,black_32%,transparent_94%)]",
        )
        .children(
          h.div
            .class(
              "absolute inset-0 flex flex-col overflow-hidden rounded-t-xl border border-b-0 border-border/80 bg-page/75 text-left",
            )
            .children(
              h.div.class("divide-y divide-border/70").children(
                ...EXAMPLE_ROUNDS.map((row) =>
                  h.div
                    .key(row.id)
                    .class(
                      `flex items-center justify-between gap-3 px-3.5 py-2.5 ${row.state === "Open" ? "bg-card/80" : ""}`,
                    )
                    .children(
                      h.div
                        .class("flex min-w-0 items-center gap-2")
                        .children(
                          h.span
                            .class(
                              `truncate text-xs font-medium ${row.state === "Draft" ? "text-muted-foreground/75" : "text-foreground/75"}`,
                            )
                            .children(row.name),
                          row.state === "Open"
                            ? h.span
                                .class(
                                  "inline-flex shrink-0 items-center gap-1 font-mono text-[9px] tracking-[0.06em] text-safelight-ink/80 uppercase",
                                )
                                .children(h.span.class("size-1 rounded-full bg-safelight/80"), "Open")
                            : null,
                        ),
                      row.state === "Draft"
                        ? h.span.class("font-mono text-[10px] text-muted-foreground/75").children("Draft")
                        : ExampleProgress(h, row.done, row.total),
                    ),
                ),
              ),
            ),
        ),
      // Heading & explanation
      h.h3
        .class("text-base font-semibold tracking-tight text-foreground")
        .children(showBatchTopicCreate ? "Start with one draft round per topic" : "Create your first round"),
      h.p.class("mt-1.5 max-w-md text-sm text-balance text-muted-foreground").children(subtitle),
      // Actions
      canWrite
        ? h.div.class("mt-5 flex items-center justify-center gap-2").children(
            showBatchTopicCreate
              ? UiButton(h, {
                  variant: "solid",
                  pending: batchCreating,
                  class: "gap-1.5",
                  onClick: opts.onCreateTopicRounds,
                  children: [IconSparkles(h, { size: 15 }), `Create ${topicCount} topic rounds`],
                })
              : UiButton(h, {
                  variant: "solid",
                  class: "gap-1.5",
                  onClick: opts.onCreateCustomRound,
                  children: [IconPlus(h, { size: 15 }), "New round"],
                }),
            Menu(h, {
              key: "rounds-starter-more-menu",
              props: {
                open: moreMenuOpen,
                align: "end",
                sideOffset: 8,
                items: moreItems.map((item) => ({ value: item.value, label: item.label })),
              },
              onEmit: {
                RequestedOpen: () => opts.onMoreMenuOpenChange(true),
                RequestedClose: () => opts.onMoreMenuOpenChange(false),
                Picked: ({ value }) => (value === "custom" ? opts.onCreateCustomRound : opts.onStartParticipantVote),
                Settled: () => undefined,
                Highlighted: () => undefined,
                RequestedQuery: () => undefined,
              },
              view: (menu) =>
                h.div.style({ display: "contents" }).children(
                  menu
                    .trigger({
                      element: h.button
                        .attr("type", "button")
                        .attr("data-slot", "menu-trigger")
                        .attr("data-variant", "outline")
                        .attr("aria-label", "More round options")
                        .class("shrink-0 text-muted-foreground hover:text-foreground"),
                    })
                    .children(IconDots(h, { size: 16 })),
                  menu
                    .positioner(
                      h.div.style({
                        margin: "0",
                        border: "0",
                        padding: "0",
                        background: "transparent",
                        overflow: "visible",
                      }),
                    )
                    ?.children(
                      menu.popup(h.div.attr("data-slot", "menu-content").class("w-72 text-left")).children(
                        ...moreItems.map((item) =>
                          menu
                            .item({
                              element: h.div.attr("data-slot", "menu-item").attr("data-layout", "rich"),
                              value: item.value,
                            })
                            .children(
                              h.span
                                .attr("data-slot", "menu-item-icon")
                                .children(
                                  item.value === "custom"
                                    ? IconAdjustmentsHorizontal(h, { size: 16 })
                                    : IconUsers(h, { size: 16 }),
                                ),
                              h.span
                                .class("flex min-w-0 flex-1 flex-col gap-0.5")
                                .children(
                                  h.span
                                    .class("text-[13px] leading-snug font-medium text-foreground")
                                    .children(item.label),
                                  h.span
                                    .class("text-xs leading-snug font-normal text-muted-foreground")
                                    .children(item.description),
                                ),
                            ),
                        ),
                      ),
                    ),
                ),
            }),
          )
        : null,
    );
};
