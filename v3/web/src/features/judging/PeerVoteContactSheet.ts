import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { Popover } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { errorText, trustedJson } from "@/api/client.ts";
import type { Submission } from "@/api/participants.ts";
import { CreateRound } from "@/api/rounds.ts";
import { FormError } from "@/components/FormError.ts";
import { IconCheck, IconChevronDown, IconMinus, IconPhoto, IconPlus } from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { toastSuccess } from "@/components/ui/toast.ts";
import { position } from "@/lib/format.ts";
import { shortlistConfigFromStyle, type VotingStyle } from "./judging.logic.ts";

const ContactSheetModel = Schema.Struct({
  style: Schema.Literals(["pick_one", "rank_top", "pick_favorite", "pick_many"]),
  pickCount: Schema.Number,
  stylePopOpen: Schema.Boolean,
  error: Schema.NullOr(Schema.String),
});

const ContactSheetMessage = UiSchema.TaggedEnum({
  SetStyle: { style: Schema.Literals(["pick_one", "rank_top", "pick_favorite", "pick_many"]) },
  StepPickCount: { delta: Schema.Number },
  SetStylePopOpen: { open: Schema.Boolean },
  Launch: {},
  LaunchSucceeded: { name: Schema.String },
  LaunchFailed: { message: Schema.String },
  SwitchToJury: {},
});

const ContactSheetEvents = UiSchema.TaggedEnum({
  RequestJury: {},
});

const styleOptions: ReadonlyArray<{ readonly value: VotingStyle; readonly label: string; readonly hint: string }> = [
  { value: "pick_one", label: "Pick 1 winner", hint: "Each participant votes for one photo." },
  { value: "rank_top", label: "Rank top N", hint: "Order favorites from 1st to Nth." },
  { value: "pick_favorite", label: "Pick N + favorite", hint: "Shortlist plus one standout #1." },
  { value: "pick_many", label: "Pick N", hint: "Unranked shortlist of equal picks." },
];

const formatStyleLabel = (style: VotingStyle, pickCount: number): string => {
  if (style === "pick_one") {
    return "Pick 1 winner";
  }

  if (style === "rank_top") {
    return `Rank top ${pickCount}`;
  }

  if (style === "pick_favorite") {
    return `Pick ${pickCount} + favorite`;
  }

  return `Pick ${pickCount}`;
};

const launchErrorMessages = {
  RoundHasNoEntries: "There are no submitted photos yet. Once photos arrive, you can open voting.",
};

export const PeerVoteContactSheet = Html.component({
  name: "PeerVoteContactSheet",
  props: Schema.Struct({
    competitionId: Schema.String,
    themeName: Schema.String,
    submissions: trustedJson<ReadonlyArray<Submission>>(),
    totalSubmissions: Schema.Number,
    canWrite: Schema.Boolean,
  }),
  model: ContactSheetModel,
  message: ContactSheetMessage,
  events: ContactSheetEvents,
}).make({
  init: () => ({
    style: "pick_one",
    pickCount: 3,
    stylePopOpen: false,
    error: null,
  }),
  update: {
    SetStyle: ($, { style }) => $.evolve({ style, stylePopOpen: false, error: null }),
    StepPickCount: ($, { delta }) =>
      $.evolve({ pickCount: Math.max(2, Math.min(20, $.model.pickCount + delta)), error: null }),
    SetStylePopOpen: ($, { open }) => $.evolve({ stylePopOpen: open }),
    Launch: ($) => {
      const { shortlist_size, ranking } = shortlistConfigFromStyle($.model.style, $.model.pickCount);

      return $.evolve({ error: null, stylePopOpen: false }).run(
        CreateRound.make({
          competitionId: $.props.competitionId,
          body: {
            name: "Participant vote",
            voters: "participants",
            scope: "all",
            shortlist_size,
            ranking,
            open: true,
            closes_at: null,
          },
        }).pipe(
          Command.match({
            onSuccess: (round) => ContactSheetMessage.LaunchSucceeded({ name: round.name }),
            onFailure: (cause) =>
              ContactSheetMessage.LaunchFailed({
                message: errorText(cause, launchErrorMessages, "Could not open participant voting."),
              }),
          }),
        ),
      );
    },
    LaunchSucceeded: ($, { name }) => $.evolve({ error: null }).run(toastSuccess(`Opened "${name}"`)),
    LaunchFailed: ($, { message }) => $.evolve({ error: message }),
    SwitchToJury: ($) => $.emit(ContactSheetEvents.RequestJury()),
  },
  view: (h, model) => {
    const { themeName, submissions, totalSubmissions, canWrite } = h.props;
    const launching = h.isRunning(CreateRound);
    const hasPhotos = totalSubmissions > 0;
    const showOverflowTile = totalSubmissions > 6;
    const visiblePhotos = showOverflowTile ? submissions.slice(0, 5) : submissions.slice(0, 6);
    const emptySlotCount = Math.max(0, 6 - visiblePhotos.length - (showOverflowTile ? 1 : 0));

    return h.div.class("flex flex-col gap-3").children(
      h.section.class("rounded-2xl border border-border bg-card shadow-[0_2px_10px_-4px_rgb(0_0_0/0.05)]").children(
        // Contact Sheet Strip
        h.div.class("rounded-t-2xl border-b border-border bg-muted/45 px-5 py-4.5").children(
          h.div
            .class("mb-3 flex flex-wrap items-center justify-between gap-2 text-xs")
            .children(
              h.span.class("font-medium text-foreground").children(`Theme: ${themeName}`),
              h.span
                .class("font-mono text-[11px] tracking-wide text-muted-foreground uppercase")
                .children(
                  hasPhotos
                    ? `${totalSubmissions} ${totalSubmissions === 1 ? "photo" : "photos"} · Shuffled blind per voter`
                    : "Waiting for first submissions",
                ),
            ),
          h.div.class("grid grid-cols-3 gap-2.5 sm:grid-cols-6").children(
            ...visiblePhotos.map((submission, index) =>
              h.div
                .key(submission.id)
                .class("relative aspect-[4/3] overflow-hidden rounded-lg bg-muted ring-1 ring-foreground/8")
                .children(
                  submission.photo?.thumb_url
                    ? h.img
                        .attr("src", submission.photo.thumb_url)
                        .attr("alt", `Submitted photo ${position(index + 1)}`)
                        .attr("loading", "lazy")
                        .attr("decoding", "async")
                        .class("size-full object-cover saturate-[0.94]")
                    : h.div
                        .class("flex size-full items-center justify-center text-muted-foreground/45")
                        .children(IconPhoto(h, { size: 18 })),
                  h.span
                    .class(
                      "absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 font-mono text-[10px] leading-none text-white backdrop-blur-xs",
                    )
                    .children(position(index + 1)),
                ),
            ),
            showOverflowTile
              ? h.div
                  .key("more-photos")
                  .class(
                    "flex aspect-[4/3] flex-col items-center justify-center rounded-lg bg-muted/90 font-mono text-[13px] font-medium text-foreground ring-1 ring-foreground/8",
                  )
                  .children(
                    `+${totalSubmissions - visiblePhotos.length}`,
                    h.span
                      .class("mt-0.5 font-sans text-[11px] font-normal text-muted-foreground")
                      .children("more photos"),
                  )
              : null,
            ...Array.from({ length: emptySlotCount }, (_, idx) => {
              const slotNum = visiblePhotos.length + idx + 1;

              return h.div
                .key(`empty-slot-${slotNum}`)
                .class(
                  "relative flex aspect-[4/3] items-end rounded-lg border border-dashed border-foreground/15 bg-card/55 p-1.5",
                )
                .children(h.span.class("font-mono text-[10px] text-muted-foreground/65").children(position(slotNum)));
            }),
          ),
        ),
        // Launch Bar
        h.div.class("flex flex-wrap items-center justify-between gap-4 px-5.5 py-5").children(
          h.div
            .class("flex flex-col gap-0.5")
            .children(
              h.h2
                .class("text-base font-semibold tracking-tight text-foreground")
                .children(hasPhotos ? "Ready for participant voting" : "Waiting for photos"),
              h.p
                .class("text-[13px] text-muted-foreground")
                .children(
                  hasPhotos
                    ? "Everyone votes on their phone in a fresh blind order. Own photos stay hidden automatically."
                    : "As soon as participants submit photos, you can open voting right here.",
                ),
            ),
          canWrite
            ? h.div.class("flex flex-wrap items-center gap-2").children(
                Popover(h, {
                  key: "contact-sheet-style-pop",
                  props: { open: model.stylePopOpen, align: "end", sideOffset: 6 },
                  onEmit: {
                    RequestedOpen: () => ContactSheetMessage.SetStylePopOpen({ open: true }),
                    RequestedClose: () => ContactSheetMessage.SetStylePopOpen({ open: false }),
                    Settled: () => undefined,
                  },
                  view: (popover) =>
                    h.div.style({ display: "contents" }).children(
                      popover
                        .trigger({
                          element: h.button
                            .attr("type", "button")
                            .attr("data-slot", "popover-trigger")
                            .attr("data-variant", "outline")
                            .class("h-9 gap-2 px-3.5 text-[13px] font-medium"),
                        })
                        .children(
                          h.span.children(formatStyleLabel(model.style, model.pickCount)),
                          IconChevronDown(h, { size: 13, class: "text-muted-foreground" }),
                        ),
                      popover.portal(h.div)?.children(
                        popover.positioner(h.div.attr("data-slot", "popover-positioner")).children(
                          popover
                            .popup(h.div.attr("data-slot", "popover-content").attr("data-layout", "menu").class("w-72"))
                            .children(
                              h.div.attr("data-slot", "popover-header").children("Voting style"),
                              h.div.attr("data-slot", "popover-list").children(
                                ...styleOptions.map((option) => {
                                  const selected = model.style === option.value;

                                  return h.button
                                    .key(option.value)
                                    .attr("type", "button")
                                    .attr("data-slot", "popover-item")
                                    .attr("data-selected", selected ? "" : undefined)
                                    .class("py-2")
                                    .on("click", ContactSheetMessage.SetStyle({ style: option.value }))
                                    .children(
                                      h.span
                                        .class("flex flex-col gap-0.5")
                                        .children(
                                          h.span
                                            .class("text-[13px] font-medium text-foreground")
                                            .children(option.label),
                                          h.span
                                            .class("text-xs leading-snug font-normal text-muted-foreground")
                                            .children(option.hint),
                                        ),
                                      selected ? IconCheck(h, { size: 14, class: "shrink-0 text-foreground" }) : null,
                                    );
                                }),
                              ),
                            ),
                        ),
                      ),
                    ),
                }),
                model.style !== "pick_one"
                  ? h.span
                      .class("inline-flex h-9 items-center overflow-hidden rounded-full border border-border bg-card")
                      .children(
                        h.button
                          .attr("type", "button")
                          .attr("aria-label", "Decrease picks")
                          .disabled(model.pickCount <= 2)
                          .class(
                            "inline-flex h-full w-7.5 cursor-pointer items-center justify-center text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-snappy)] hover:bg-muted hover:text-foreground disabled:cursor-default disabled:opacity-35 motion-safe:active:scale-[0.94]",
                          )
                          .on("click", ContactSheetMessage.StepPickCount({ delta: -1 }))
                          .children(IconMinus(h, { size: 12 })),
                        h.span
                          .class("min-w-7 text-center font-mono text-xs font-medium tabular-nums")
                          .children(String(model.pickCount)),
                        h.button
                          .attr("type", "button")
                          .attr("aria-label", "Increase picks")
                          .disabled(model.pickCount >= 20)
                          .class(
                            "inline-flex h-full w-7.5 cursor-pointer items-center justify-center text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-snappy)] hover:bg-muted hover:text-foreground disabled:cursor-default disabled:opacity-35 motion-safe:active:scale-[0.94]",
                          )
                          .on("click", ContactSheetMessage.StepPickCount({ delta: 1 }))
                          .children(IconPlus(h, { size: 12 })),
                      )
                  : null,
                UiButton(h, {
                  variant: "solid",
                  pending: launching,
                  disabled: !hasPhotos,
                  onClick: ContactSheetMessage.Launch(),
                  children: "Start voting",
                }),
              )
            : null,
        ),
        model.error ? h.div.class("px-5.5 pb-4").children(FormError(h, model.error)) : null,
      ),
      h.div
        .class("flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted-foreground")
        .children(
          h.span.children("Tiebreakers can be launched directly from results with one click."),
          canWrite
            ? h.span
                .class("inline-flex items-center gap-1")
                .children(
                  "Prefer external judges?",
                  h.button
                    .attr("type", "button")
                    .class(
                      "cursor-pointer border-0 bg-transparent p-0 text-xs text-muted-foreground underline decoration-foreground/25 underline-offset-3 hover:text-foreground hover:decoration-foreground",
                    )
                    .on("click", ContactSheetMessage.SwitchToJury())
                    .children("Set up a jury instead"),
                )
            : null,
        ),
    );
  },
});
