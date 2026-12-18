import * as Effect from "effect/Effect";
import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";
import { type ApiError, errorText, trustedJson } from "@/api/client.ts";
import { UploadBatch, UploadEvent, type UploadFailureReason } from "@/api/uploads.ts";
import { FormError } from "@/components/FormError.ts";
import { IconCheck, IconPhoto } from "@/components/icons.ts";
import { SheetView } from "@/components/Sheet.ts";
import { m } from "@/paraglide/messages.js";
import type { NumberedTopic } from "../LivePage.logic.ts";

export const uploadFailureText = (reason: UploadFailureReason): string => {
  if (reason === "topic_not_open") {
    return m.live_not_open_anymore();
  }

  if (reason === "format_not_allowed") {
    return m.live_format_not_allowed();
  }

  return m.live_upload_failed();
};

const UploadSheetFileRef = Html.ref("UploadSheetFile", "input");

const UploadSheetMessage = UiSchema.TaggedEnum({
  Reset: {},
  OpenChanged: { open: Schema.Boolean },
  OpenedPicker: {},
  PickedFile: { file: Schema.instanceOf(File) },
  UploadEventReceived: { event: UploadEvent },
  UploadFailed: { error: trustedJson<ApiError>() },
  AutoCloseElapsed: {},
});

const DelayAutoClose = Command.make("UploadSheetAutoClose", {}, () =>
  Effect.sleep("700 millis").pipe(Effect.as(UploadSheetMessage.AutoCloseElapsed())),
);

export const UploadSheetEvents = UiSchema.TaggedEnum({
  OpenChanged: { open: Schema.Boolean },
});

export const UploadSheet = Html.component({
  name: "LiveUploadSheet",
  props: Schema.Struct({
    topic: trustedJson<NumberedTopic>(),
    open: Schema.Boolean,
    participantId: Schema.String,
  }),
  model: Schema.Struct({
    step: Schema.Literals(["pick", "uploading", "uploaded"]),
    file: Schema.String,
    percent: Schema.Number,
    error: Schema.NullOr(Schema.String),
  }),
  message: UploadSheetMessage,
  events: UploadSheetEvents,
}).make({
  init: () => ({
    step: "pick",
    file: "",
    percent: 0,
    error: null,
  }),
  onPropsChange: (props, previous) => {
    if (!props.open && previous.open) {
      return UploadSheetMessage.Reset();
    }

    return undefined;
  },
  update: {
    Reset: ($) => $.evolve({ step: "pick", file: "", percent: 0, error: null }),
    OpenChanged: ($, { open }) => {
      if (!open && $.model.step !== "pick") {
        return $.model;
      }

      return $.emit(UploadSheetEvents.OpenChanged({ open }));
    },
    OpenedPicker: ($) => $.run(HtmlCommand.showPicker(UploadSheetFileRef, () => Component.noop)),
    PickedFile: ($, { file }) =>
      $.evolve({ step: "uploading", file: file.name, percent: 0, error: null }).run(
        UploadBatch.make({
          participantId: $.props.participantId,
          items: [{ topicId: $.props.topic.id, file }],
        }).pipe(
          Command.match({
            onSuccess: (event) => UploadSheetMessage.UploadEventReceived({ event }),
            onFailure: (error) => UploadSheetMessage.UploadFailed({ error }),
          }),
        ),
      ),
    UploadEventReceived: ($, { event }) =>
      Match.value(event).pipe(
        Match.tagsExhaustive({
          SlotProgress: ({ percent }) => $.evolve({ percent }),
          SlotUploaded: () => $.evolve({ percent: 100 }),
          SlotFailed: () => $.model,
          Committing: () => $.evolve({ percent: 100 }),
          BatchFinished: ({ committed, failed }) => {
            if (committed.length > 0) {
              return $.evolve({ step: "uploaded", percent: 100, error: null }).run(DelayAutoClose.make({}));
            }

            const reason = failed[0]?.reason ?? "upload_failed";

            return $.evolve({ step: "pick", percent: 0, error: uploadFailureText(reason) });
          },
        }),
      ),
    UploadFailed: ($, { error }) =>
      $.evolve({
        step: "pick",
        percent: 0,
        error: errorText(error, { TopicNotOpen: m.live_not_open_anymore() }, m.live_upload_failed()),
      }),
    AutoCloseElapsed: ($) => $.emit(UploadSheetEvents.OpenChanged({ open: false })),
  },
  view: (h, model) => {
    const { topic, open } = h.props;
    const pct = model.step === "uploaded" ? 100 : Math.round(model.percent);

    return SheetView(h, {
      key: "live-upload-sheet",
      open,
      onOpenChange: (next) => UploadSheetMessage.OpenChanged({ open: next }),
      title: topic.status === "done" ? m.live_replace_photo() : m.live_upload(),
      description: `${m.live_topic({ n: topic.number })}${topic.name ? ` · ${topic.name}` : ""}`,
      children:
        model.step === "pick"
          ? [
              h.input
                .ref(UploadSheetFileRef)
                .attrs({ type: "file", accept: "image/*", hidden: "" })
                .value("")
                .on("change", ({ files }) => {
                  const file = files[0];

                  return file ? UploadSheetMessage.PickedFile({ file }) : undefined;
                }),
              h.button
                .attr("type", "button")
                .class(
                  "flex h-40 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-muted/50 font-medium transition-[scale,background-color] duration-150 ease-(--ease-snappy) hover:bg-muted active:scale-[0.98] motion-reduce:active:scale-100",
                )
                .on("click", UploadSheetMessage.OpenedPicker())
                .children(
                  IconPhoto(h, { size: 32, stroke: 1.5, class: "text-muted-foreground" }),
                  m.live_choose_photo(),
                ),
              FormError(h, model.error),
              h.button
                .attr("type", "button")
                .attr("data-slot", "drawer-close")
                .class("h-11")
                .on("click", UploadSheetMessage.OpenChanged({ open: false }))
                .children(m.live_cancel()),
            ]
          : h.div.class("flex h-40 flex-col justify-center gap-3 rounded-2xl bg-muted/50 px-4").children(
              h.div.class("flex items-center gap-3").children(
                h.span
                  .class("flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted")
                  .children(
                    model.step === "uploaded"
                      ? IconCheck(h, { size: 20, stroke: 2.5, class: "text-leaf-ink" })
                      : IconPhoto(h, { size: 20, class: "text-muted-foreground" }),
                  ),
                h.div.class("flex min-w-0 flex-col").children(
                  h.span.class("truncate font-mono text-sm").children(model.file),
                  h.span
                    .attr("aria-live", "polite")
                    .class("text-sm text-muted-foreground")
                    .children(model.step === "uploaded" ? m.live_uploaded() : m.live_uploading()),
                ),
              ),
              h.div
                .attr("role", "progressbar")
                .attr("data-slot", "progress")
                .attr("aria-label", m.live_uploading())
                .attr("aria-valuemin", "0")
                .attr("aria-valuemax", "100")
                .attr("aria-valuenow", String(pct))
                .class("min-w-0")
                .children(
                  h.div
                    .attr("data-slot", "progress-track")
                    .class("h-1.5 rounded-full")
                    .children(
                      h.div
                        .attr("data-slot", "progress-indicator")
                        .class(
                          `rounded-full motion-safe:transition-[width] motion-safe:duration-150 ${
                            model.step === "uploaded" ? "bg-leaf" : "bg-safelight"
                          }`,
                        )
                        .style({ width: `${pct}%` }),
                    ),
                ),
            ),
    });
  },
});
