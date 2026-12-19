import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { Popover } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import { OpenRoundsBatch, type Round, UpdateRoundsWindowBatch } from "@/api/rounds.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { IconClock, IconSettings } from "@/components/icons.ts";
import { UiButton, UiInput } from "@/components/ui/kit.ts";
import { toastError, toastSuccess } from "@/components/ui/toast.ts";
import { NowShared } from "@/lib/now.ts";
import { roundState } from "@/lib/rounds.ts";
import { formatIn, instantOf, wallClockOf } from "@/lib/timeZone.ts";
import { formatCompactCountdown } from "./coverage.logic.ts";

type WindowStatus = "open" | "draft" | "closed";

const WindowActionKindSchema = Schema.Literals(["deadline", "clear-deadline", "close", "reopen"]);

const JudgingWindowBarProps = Schema.Struct({
  competition: trustedJson<Competition>(),
  rounds: trustedJson<ReadonlyArray<Round>>(),
  canWrite: Schema.Boolean,
});

const JudgingWindowBarModel = Schema.Struct({
  deadlineOpen: Schema.Boolean,
  customDeadline: Schema.String,
  confirmCloseOpen: Schema.Boolean,
});

const JudgingWindowBarMessage = UiSchema.TaggedEnum({
  SetDeadlineOpen: { open: Schema.Boolean, initialWallClock: Schema.optionalKey(Schema.String) },
  UpdatedCustomDeadline: { value: Schema.String },
  SetConfirmCloseOpen: { open: Schema.Boolean },
  ClickedOpenAll: { roundIds: Schema.Array(Schema.String) },
  FinishedOpenAll: { opened: Schema.Number, skipped: Schema.Number },
  ClickedUpdateWindow: {
    roundIds: Schema.Array(Schema.String),
    closesAt: Schema.NullOr(Schema.String),
    kind: WindowActionKindSchema,
  },
  FinishedUpdateWindow: {
    updated: Schema.Number,
    failed: Schema.Number,
    closesAt: Schema.NullOr(Schema.String),
    kind: WindowActionKindSchema,
  },
  ClickedSettings: {},
});

export const JudgingWindowBarEvents = UiSchema.TaggedEnum({
  OpenedSettings: {},
});

const JudgingStatusIcon = <M>(h: Html.H<M>, status: WindowStatus) => {
  if (status === "open") {
    return h.svg
      .attrs({
        xmlns: "http://www.w3.org/2000/svg",
        width: "15",
        height: "15",
        viewBox: "0 0 16 16",
        fill: "none",
        "aria-hidden": "true",
      })
      .class("shrink-0 text-leaf")
      .children(
        h.circle.attrs({ cx: "8", cy: "8", r: "6", stroke: "currentColor", "stroke-width": "1.5" }),
        h.circle.attrs({ cx: "8", cy: "8", r: "3", fill: "currentColor" }),
      );
  }

  if (status === "draft") {
    return h.svg
      .attrs({
        xmlns: "http://www.w3.org/2000/svg",
        width: "15",
        height: "15",
        viewBox: "0 0 16 16",
        fill: "none",
        "aria-hidden": "true",
      })
      .class("shrink-0 text-muted-foreground")
      .children(
        h.circle.attrs({
          cx: "8",
          cy: "8",
          r: "6",
          stroke: "currentColor",
          "stroke-width": "1.5",
          "stroke-dasharray": "2.4 2.3",
          "stroke-linecap": "round",
        }),
      );
  }

  return h.svg
    .attrs({
      xmlns: "http://www.w3.org/2000/svg",
      width: "15",
      height: "15",
      viewBox: "0 0 16 16",
      fill: "none",
      "aria-hidden": "true",
    })
    .class("shrink-0 text-muted-foreground")
    .children(
      h.circle.attrs({ cx: "8", cy: "8", r: "6.75", fill: "currentColor", opacity: "0.72" }),
      h.path.attrs({
        d: "M5.2 8.15 7.1 10 10.9 6.1",
        stroke: "var(--ui-card)",
        "stroke-width": "1.6",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      }),
    );
};

const shiftIsoByHours = (baseIso: string | null, nowMs: number, hours: number): string => {
  const baseMs = baseIso !== null ? Math.max(new Date(baseIso).getTime(), nowMs) : nowMs;

  return new Date(baseMs + hours * 3_600_000).toISOString();
};

export const JudgingWindowBar = Html.component({
  name: "JudgingWindowBar",
  props: JudgingWindowBarProps,
  model: JudgingWindowBarModel,
  message: JudgingWindowBarMessage,
  events: JudgingWindowBarEvents,
  reads: { now: NowShared },
}).make({
  init: () => ({
    deadlineOpen: false,
    customDeadline: "",
    confirmCloseOpen: false,
  }),
  update: {
    SetDeadlineOpen: ($, { open, initialWallClock }) =>
      $.evolve({
        deadlineOpen: open,
        customDeadline: open && initialWallClock !== undefined ? initialWallClock : $.model.customDeadline,
      }),
    UpdatedCustomDeadline: ($, { value }) => $.evolve({ customDeadline: value }),
    SetConfirmCloseOpen: ($, { open }) => $.evolve({ confirmCloseOpen: open }),
    ClickedOpenAll: ($, { roundIds }) =>
      $.run(
        OpenRoundsBatch.make({
          competitionId: $.props.competition.id,
          roundIds,
        }).pipe(Command.map(({ opened, skipped }) => JudgingWindowBarMessage.FinishedOpenAll({ opened, skipped }))),
      ),
    FinishedOpenAll: ($, { opened, skipped }) => {
      if (opened === 0) {
        return $.run(toastError("Judging couldn't be opened yet. Make sure photos have been submitted."));
      }

      const suffix = skipped > 0 ? ` (${skipped} skipped with no entries)` : "";

      return $.run(toastSuccess(`Judging is now open${suffix}.`));
    },
    ClickedUpdateWindow: ($, { roundIds, closesAt, kind }) =>
      $.evolve({
        deadlineOpen: false,
        confirmCloseOpen: kind === "close" ? $.model.confirmCloseOpen : false,
      }).run(
        UpdateRoundsWindowBatch.make({
          competitionId: $.props.competition.id,
          roundIds,
          closesAt,
        }).pipe(
          Command.map(({ updated, failed }) =>
            JudgingWindowBarMessage.FinishedUpdateWindow({ updated, failed, closesAt, kind }),
          ),
        ),
      ),
    FinishedUpdateWindow: ($, { updated, failed, closesAt, kind }) => {
      const next = $.evolve({ confirmCloseOpen: false });

      if (updated === 0) {
        if (kind === "close") {
          return next.run(toastError("Couldn't close judging. Try again."));
        }

        if (kind === "reopen") {
          return next.run(toastError("Couldn't reopen judging. Try again."));
        }

        return next.run(toastError("Couldn't update the closing deadline. Try again."));
      }

      if (kind === "close") {
        return next.run(
          toastSuccess(failed > 0 ? "Closed open rounds (some couldn't be updated)." : "Judging closed."),
        );
      }

      if (kind === "reopen") {
        return next.run(toastSuccess("Judging window reopened."));
      }

      if (kind === "clear-deadline" || closesAt === null) {
        return next.run(toastSuccess("Automatic closing deadline removed."));
      }

      return next.run(toastSuccess(`Deadline moved to ${formatIn(closesAt, $.props.competition.time_zone)}.`));
    },
    ClickedSettings: ($) => $.emit(JudgingWindowBarEvents.OpenedSettings()),
  },
  view: (h, model) => {
    const { competition, rounds, canWrite } = h.props;
    const now = h.reads.now;
    const nowDate = new Date(now);
    const openRounds = rounds.filter((round) => roundState(round, nowDate) === "Open");
    const draftRounds = rounds.filter((round) => roundState(round, nowDate) === "Draft");
    const closedRounds = rounds.filter((round) => roundState(round, nowDate) === "Closed");

    const status: WindowStatus = openRounds.length > 0 ? "open" : draftRounds.length > 0 ? "draft" : "closed";

    const nextCloseIso =
      openRounds
        .map((round) => round.closes_at)
        .filter((iso): iso is string => iso !== null)
        .sort()[0] ?? null;

    const countdown = status === "open" ? formatCompactCountdown(nextCloseIso, now) : null;
    const openingAll = h.isRunning(OpenRoundsBatch);
    const updatingWindow = h.isRunning(UpdateRoundsWindowBatch);
    const openRoundIds = openRounds.map((round) => round.id);
    const draftRoundIds = draftRounds.map((round) => round.id);
    const closedRoundIds = closedRounds.map((round) => round.id);
    const initialWallClock = wallClockOf(nextCloseIso, competition.time_zone);

    const headline = Match.value(status).pipe(
      Match.when("open", () => "Judging is open"),
      Match.when("draft", () => "Judging is in draft"),
      Match.when("closed", () => "Judging has closed"),
      Match.exhaustive,
    );

    const subtitle = Match.value(status).pipe(
      Match.when("open", () =>
        nextCloseIso !== null ? `Closes ${formatIn(nextCloseIso, competition.time_zone)}` : "No automatic close time",
      ),
      Match.when("draft", () => "Not open to jurors yet"),
      Match.when("closed", () => "Ballots locked · Results ready"),
      Match.exhaustive,
    );

    const popoverItemClass =
      "flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-muted disabled:opacity-50";

    const customIso = model.customDeadline ? instantOf(model.customDeadline, competition.time_zone) : null;

    return h.div.style({ display: "contents" }).children(
      h.section
        .attr("aria-label", "Judging window")
        .class(
          "flex flex-wrap items-center justify-between gap-x-5 gap-y-3 rounded-xl border border-border bg-muted/55 py-2.5 ps-3.5 pe-3",
        )
        .children(
          h.div
            .class("flex min-w-0 items-center gap-3")
            .children(
              h.span
                .attr("aria-hidden", "true")
                .class(
                  "flex size-7 shrink-0 items-center justify-center rounded-lg border border-border bg-card shadow-2xs",
                )
                .children(JudgingStatusIcon(h, status)),
              h.div
                .class("flex min-w-0 flex-col gap-0.5")
                .children(
                  h.div
                    .class(
                      "flex flex-wrap items-center gap-2 text-sm leading-5 font-semibold tracking-[-0.01em] text-foreground",
                    )
                    .children(
                      h.span.children(headline),
                      countdown !== null
                        ? h.span
                            .class("font-mono text-[11.5px] font-normal text-foreground tabular-nums")
                            .children(countdown)
                        : null,
                    ),
                  h.span.class("text-xs leading-4.5 text-muted-foreground").children(subtitle),
                ),
            ),
          canWrite
            ? h.div.class("flex shrink-0 flex-wrap items-center gap-2").children(
                status === "open"
                  ? [
                      draftRoundIds.length > 0
                        ? UiButton(h, {
                            variant: "solid",
                            class: "h-8 px-3 text-xs",
                            disabled: openingAll,
                            pending: openingAll,
                            onClick: JudgingWindowBarMessage.ClickedOpenAll({ roundIds: draftRoundIds }),
                            children: "Open remaining",
                          })
                        : null,
                      Popover(h, {
                        key: "judging-deadline-popover",
                        props: {
                          open: model.deadlineOpen,
                          align: "end",
                          sideOffset: 6,
                        },
                        onEmit: {
                          RequestedOpen: () =>
                            JudgingWindowBarMessage.SetDeadlineOpen({ open: true, initialWallClock }),
                          RequestedClose: () => JudgingWindowBarMessage.SetDeadlineOpen({ open: false }),
                          Settled: () => undefined,
                        },
                        view: (popover) => {
                          let trigger = h.button
                            .attr("data-slot", "popover-trigger")
                            .attr("data-variant", "raised")
                            .attr("type", "button")
                            .disabled(updatingWindow)
                            .class("h-8 gap-1.5 px-3 text-xs");

                          if (model.deadlineOpen) {
                            trigger = trigger.attr("data-open", "");
                          }

                          if (updatingWindow) {
                            trigger = trigger.attr("data-disabled", "");
                          }

                          return h.div.style({ display: "contents" }).children(
                            popover.trigger({ element: trigger }).children(IconClock(h, { size: 14 }), "Edit deadline"),
                            popover.portal(h.div)?.children(
                              popover.positioner(h.div).children(
                                popover.popup(h.div.attr("data-slot", "popover-content").class("w-68 p-1.5")).children(
                                  h.div
                                    .class("px-2.5 pt-1 pb-1.5 text-[11px] font-medium text-muted-foreground")
                                    .children("Adjust closing time"),
                                  h.button
                                    .attr("type", "button")
                                    .class(popoverItemClass)
                                    .disabled(updatingWindow)
                                    .on(
                                      "click",
                                      JudgingWindowBarMessage.ClickedUpdateWindow({
                                        roundIds: openRoundIds,
                                        closesAt: shiftIsoByHours(nextCloseIso, now, 24),
                                        kind: "deadline",
                                      }),
                                    )
                                    .children(
                                      h.span.children("Extend +24 hours"),
                                      h.span.class("font-mono text-[11px] text-muted-foreground").children("+1d"),
                                    ),
                                  h.button
                                    .attr("type", "button")
                                    .class(popoverItemClass)
                                    .disabled(updatingWindow)
                                    .on(
                                      "click",
                                      JudgingWindowBarMessage.ClickedUpdateWindow({
                                        roundIds: openRoundIds,
                                        closesAt: shiftIsoByHours(nextCloseIso, now, 72),
                                        kind: "deadline",
                                      }),
                                    )
                                    .children(
                                      h.span.children("Extend +3 days"),
                                      h.span.class("font-mono text-[11px] text-muted-foreground").children("+3d"),
                                    ),
                                  nextCloseIso !== null
                                    ? h.button
                                        .attr("type", "button")
                                        .class(popoverItemClass)
                                        .disabled(updatingWindow)
                                        .on(
                                          "click",
                                          JudgingWindowBarMessage.ClickedUpdateWindow({
                                            roundIds: openRoundIds,
                                            closesAt: null,
                                            kind: "clear-deadline",
                                          }),
                                        )
                                        .children(
                                          h.span.children("Remove deadline"),
                                          h.span.class("text-[11px] text-muted-foreground").children("Manual close"),
                                        )
                                    : null,
                                  h.div.class("my-1.5 h-px bg-border"),
                                  h.form
                                    .class("flex items-center gap-1.5 px-1.5 pb-1")
                                    .on(
                                      "submit",
                                      customIso !== null
                                        ? JudgingWindowBarMessage.ClickedUpdateWindow({
                                            roundIds: openRoundIds,
                                            closesAt: customIso,
                                            kind: "deadline",
                                          })
                                        : JudgingWindowBarMessage.SetDeadlineOpen({ open: false }),
                                      { preventDefault: true },
                                    )
                                    .children(
                                      UiInput(h, {
                                        type: "datetime-local",
                                        "aria-label": "Custom closing deadline",
                                        value: model.customDeadline,
                                        class: "h-8 min-w-0 flex-1 px-2 text-xs",
                                        onInput: (value) => JudgingWindowBarMessage.UpdatedCustomDeadline({ value }),
                                      }),
                                      UiButton(h, {
                                        type: "submit",
                                        class: "h-8 px-3 text-xs",
                                        disabled: updatingWindow || customIso === null,
                                        children: "Set",
                                      }),
                                    ),
                                ),
                              ),
                            ),
                          );
                        },
                      }),
                      UiButton(h, {
                        class: "h-8 px-3 text-xs",
                        disabled: updatingWindow,
                        onClick: JudgingWindowBarMessage.SetConfirmCloseOpen({ open: true }),
                        children: "Close now",
                      }),
                    ]
                  : status === "draft"
                    ? UiButton(h, {
                        variant: "solid",
                        class: "h-8 px-3.5 text-xs",
                        disabled: openingAll,
                        pending: openingAll,
                        onClick: JudgingWindowBarMessage.ClickedOpenAll({ roundIds: draftRoundIds }),
                        children: "Open judging",
                      })
                    : closedRoundIds.length > 0
                      ? UiButton(h, {
                          variant: "raised",
                          class: "h-8 px-3 text-xs",
                          disabled: updatingWindow,
                          pending: updatingWindow,
                          onClick: JudgingWindowBarMessage.ClickedUpdateWindow({
                            roundIds: closedRoundIds,
                            closesAt: null,
                            kind: "reopen",
                          }),
                          children: "Reopen window",
                        })
                      : null,
                h.span.attr("aria-hidden", "true").class("mx-0.5 h-4.5 w-px bg-border"),
                UiButton(h, {
                  variant: "ghost",
                  class: "size-8 text-muted-foreground hover:text-foreground",
                  "aria-label": "Judging settings",
                  title: "Judging settings",
                  onClick: JudgingWindowBarMessage.ClickedSettings(),
                  children: IconSettings(h, { size: 15 }),
                }),
              )
            : null,
        ),
      ConfirmDialogView(h, {
        key: "judging-close-all-confirm",
        open: model.confirmCloseOpen,
        title: "Close judging?",
        description: "Ballots will lock right away and jurors won't be able to submit or edit votes until you reopen.",
        action: "Close judging",
        pending: updatingWindow,
        onOpenChange: (open) => JudgingWindowBarMessage.SetConfirmCloseOpen({ open }),
        onConfirm: JudgingWindowBarMessage.ClickedUpdateWindow({
          roundIds: openRoundIds,
          closesAt: new Date(now).toISOString(),
          kind: "close",
        }),
      }),
    );
  },
});
