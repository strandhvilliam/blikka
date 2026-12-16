import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { Dialog } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { errorText, trustedJson } from "@/api/client.ts";
import { type Competition, UpdateCompetition } from "@/api/competitions.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import { IconClock, IconX } from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { toastSuccess } from "@/components/ui/toast.ts";
import { WallClockInput } from "@/components/WallClockInput.ts";
import { instantOf, wallClockOf, zoneName } from "@/lib/timeZone.ts";
import type { MockRoomPhoto } from "./overviewMock.ts";
import { extendDeadline } from "./PublishedOverview.logic.ts";

export const RoomPhotoDialog = <M>(
  h: Html.H<M>,
  opts: {
    readonly key: string;
    readonly photo: MockRoomPhoto | null;
    readonly onClose: M;
  },
) =>
  Dialog(h, {
    key: opts.key,
    props: { open: opts.photo !== null },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: () => opts.onClose,
      Settled: () => undefined,
    },
    view: (dialog) =>
      h.div
        .style({ display: "contents" })
        .children(
          dialog
            .portal(h.div)
            ?.children(
              dialog.backdrop(
                h.div.attr("data-slot", "dialog-backdrop").class("fixed inset-0 z-50 bg-black/65 backdrop-blur-xs"),
              ),
              dialog
                .viewport(h.div.class("fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4"))
                .children(
                  dialog
                    .popup(
                      h.div
                        .attr("data-slot", "dialog-content")
                        .class(
                          "relative flex w-[min(44rem,calc(100%-2rem))] flex-col gap-4 rounded-xl border border-border bg-card p-5 text-foreground",
                        ),
                    )
                    .children(
                      opts.photo
                        ? h.div
                            .style({ display: "contents" })
                            .children(
                              dialog
                                .close(
                                  h.button
                                    .attr("data-slot", "dialog-close")
                                    .attr("data-variant", "ghost")
                                    .attr("aria-label", "Close preview")
                                    .class(
                                      "absolute top-3 end-3 size-8 p-0 text-muted-foreground hover:text-foreground",
                                    ),
                                )
                                .children(IconX(h, { "aria-hidden": true, size: 18 })),
                              h.div
                                .class("flex flex-col gap-1 pe-8")
                                .children(
                                  dialog
                                    .title(
                                      h.h2
                                        .attr("data-slot", "dialog-title")
                                        .class("flex items-baseline gap-2 text-base font-semibold"),
                                    )
                                    .children(
                                      h.span
                                        .class("font-mono text-sm font-normal text-muted-foreground tabular-nums")
                                        .children(`#${opts.photo.reference}`),
                                      h.span(opts.photo.participantName),
                                    ),
                                  dialog
                                    .description(
                                      h.p
                                        .attr("data-slot", "dialog-description")
                                        .class(
                                          "m-0 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-xs text-muted-foreground",
                                        ),
                                    )
                                    .children(
                                      h.span(opts.photo.camera),
                                      h.span(opts.photo.settings),
                                      h.span(opts.photo.timeAgo),
                                    ),
                                ),
                              h.div
                                .class("overflow-hidden rounded-xl bg-muted")
                                .children(
                                  h.img
                                    .attr("src", opts.photo.fullUrl)
                                    .attr("alt", `Photo by ${opts.photo.participantName}`)
                                    .class("max-h-[65dvh] w-full object-contain"),
                                ),
                            )
                        : null,
                    ),
                ),
            ),
        ),
  });

const ScheduleMessage = UiSchema.TaggedEnum({
  SyncedOpen: {},
  OpenChanged: { open: Schema.Boolean },
  UpdatedOpens: { value: Schema.String },
  UpdatedCloses: { value: Schema.String },
  ExtendedCloses: { minutes: Schema.Number },
  ClearedCloses: {},
  Submitted: {},
  Succeeded: {},
  Failed: { message: Schema.String },
});

export const ScheduleDialogEvents = UiSchema.TaggedEnum({
  OpenChanged: { open: Schema.Boolean },
});

const extendOptions = [
  { minutes: 15, label: "+15m" },
  { minutes: 30, label: "+30m" },
  { minutes: 60, label: "+1h" },
] as const;

export const EventScheduleDialog = Html.component({
  name: "EventScheduleDialog",
  props: Schema.Struct({
    open: Schema.Boolean,
    competition: trustedJson<Competition>(),
  }),
  model: Schema.Struct({
    opens: Schema.String,
    closes: Schema.String,
    error: Schema.NullOr(Schema.String),
  }),
  message: ScheduleMessage,
  events: ScheduleDialogEvents,
}).make({
  init: ($) => {
    const zone = $.props.competition.time_zone;

    return {
      opens: wallClockOf($.props.competition.opens_at, zone),
      closes: wallClockOf($.props.competition.closes_at, zone),
      error: null,
    };
  },
  onPropsChange: (props, previous) => {
    if (props.open && !previous.open) {
      return ScheduleMessage.SyncedOpen();
    }

    return undefined;
  },
  update: {
    SyncedOpen: ($) => {
      const zone = $.props.competition.time_zone;

      return $.evolve({
        opens: wallClockOf($.props.competition.opens_at, zone),
        closes: wallClockOf($.props.competition.closes_at, zone),
        error: null,
      });
    },
    OpenChanged: ($, { open }) => $.emit(ScheduleDialogEvents.OpenChanged({ open })),
    UpdatedOpens: ($, { value }) => $.evolve({ opens: value, error: null }),
    UpdatedCloses: ($, { value }) => $.evolve({ closes: value, error: null }),
    ExtendedCloses: ($, { minutes }) => {
      const zone = $.props.competition.time_zone;
      const now = new Date();
      const currentIso = instantOf($.model.closes, zone) ?? now.toISOString();
      const nextIso = extendDeadline(currentIso, minutes, now);

      return $.evolve({ closes: wallClockOf(nextIso, zone), error: null });
    },
    ClearedCloses: ($) => $.evolve({ closes: "", error: null }),
    Submitted: ($) => {
      const zone = $.props.competition.time_zone;

      return $.evolve({ error: null }).run(
        UpdateCompetition.make({
          id: $.props.competition.id,
          body: {
            opens_at: instantOf($.model.opens, zone),
            closes_at: instantOf($.model.closes, zone),
          },
        }).pipe(
          Command.match({
            onSuccess: () => ScheduleMessage.Succeeded(),
            onFailure: (error) =>
              ScheduleMessage.Failed({
                message: errorText(
                  error,
                  { CompetitionWindowInvalid: "Submissions have to close after they open." },
                  "Couldn't save the schedule. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    Succeeded: ($) =>
      $.evolve({ error: null })
        .emit(ScheduleDialogEvents.OpenChanged({ open: false }))
        .run(toastSuccess("Schedule updated")),
    Failed: ($, { message }) => $.evolve({ error: message }),
  },
  view: (h, model) => {
    const { open, competition } = h.props;
    const zone = competition.time_zone;
    const pending = h.isRunning(UpdateCompetition);

    const unchanged =
      model.opens === wallClockOf(competition.opens_at, zone) &&
      model.closes === wallClockOf(competition.closes_at, zone);

    const hasExisting = Boolean(competition.opens_at || competition.closes_at);

    return FormDialogView(h, {
      key: "event-schedule-dialog",
      open,
      title: hasExisting ? "Edit schedule" : "Set schedule",
      description: `Times in ${zoneName(zone)}. Leave closing empty for no deadline.`,
      onOpenChange: (next) => ScheduleMessage.OpenChanged({ open: next }),
      children: h.form
        .class("flex flex-col gap-5")
        .on("submit", () => ScheduleMessage.Submitted(), { preventDefault: true })
        .children(
          h.div.class("flex flex-col gap-4").children(
            WallClockInput(h, {
              idPrefix: h.id("opens"),
              label: "Opens",
              value: model.opens,
              disabled: pending,
              onChange: (value) => ScheduleMessage.UpdatedOpens({ value }),
            }),
            h.div.class("flex flex-col gap-2.5").children(
              WallClockInput(h, {
                idPrefix: h.id("closes"),
                label: "Closes",
                value: model.closes,
                disabled: pending,
                onChange: (value) => ScheduleMessage.UpdatedCloses({ value }),
              }),
              h.div.class("flex flex-wrap items-center gap-1.5").children(
                ...extendOptions.map((option) =>
                  UiButton(h, {
                    variant: "outline",
                    class: "h-7 gap-1 px-2.5 font-mono text-xs",
                    disabled: pending,
                    onClick: ScheduleMessage.ExtendedCloses({ minutes: option.minutes }),
                    children: [IconClock(h, { "aria-hidden": true, size: 12 }), option.label],
                  }),
                ),
                model.closes
                  ? UiButton(h, {
                      variant: "ghost",
                      class: "ms-auto h-7 px-2.5 text-xs text-muted-foreground",
                      disabled: pending,
                      onClick: ScheduleMessage.ClearedCloses(),
                      children: "Clear",
                    })
                  : null,
              ),
            ),
          ),
          FormError(h, model.error),
          h.div.class("flex justify-end gap-2").children(
            UiButton(h, {
              disabled: pending,
              onClick: ScheduleMessage.OpenChanged({ open: false }),
              children: "Cancel",
            }),
            UiButton(h, {
              type: "submit",
              variant: "solid",
              pending,
              disabled: pending || unchanged,
              children: "Save schedule",
            }),
          ),
        ),
    });
  },
});
