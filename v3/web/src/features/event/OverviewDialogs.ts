import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { Dialog } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { IconCheck, IconCopy, IconExternalLink, IconX } from "@/components/icons.ts";
import { QrCode } from "@/components/QrCode.ts";
import { UiButton, UiLinkButton } from "@/components/ui/kit.ts";
import { CopyText } from "@/components/ui/toast.ts";
import type { MockRoomPhoto } from "./overviewMock.ts";

const browserOrigin = () => globalThis.location?.origin ?? "";

const ResetCopiedTimer = Command.make("event/ResetEventQrCopied", { mode: "switch" }, () =>
  Effect.sleep("1500 millis"),
);

const EventQrMessage = UiSchema.TaggedEnum({
  OpenChanged: { open: Schema.Boolean },
  ClickedCopy: {},
  FinishedCopy: { ok: Schema.Boolean },
  ResetCopied: {},
});

export const EventQrEvents = UiSchema.TaggedEnum({
  OpenChanged: { open: Schema.Boolean },
});

export const EventQrDialog = Html.component({
  name: "EventQrDialog",
  props: Schema.Struct({
    open: Schema.Boolean,
    title: Schema.String,
    eventName: Schema.String,
    subtitle: Schema.String,
    path: Schema.String,
    statusText: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({
    copied: Schema.Boolean,
  }),
  message: EventQrMessage,
  events: EventQrEvents,
}).make({
  init: () => ({ copied: false }),
  update: {
    OpenChanged: ($, { open }) => $.emit(EventQrEvents.OpenChanged({ open })),
    ClickedCopy: ($) => {
      const origin = browserOrigin();
      const fullUrl = origin ? `${origin}${$.props.path}` : $.props.path;

      return $.run(
        CopyText.make({
          text: fullUrl,
          toastTitle: "Event link copied",
          errorTitle: "Couldn't copy the event link.",
        }).pipe(Command.map((ok) => EventQrMessage.FinishedCopy({ ok }))),
      );
    },
    FinishedCopy: ($, { ok }) =>
      ok
        ? $.evolve({ copied: true }).run(ResetCopiedTimer.make().pipe(Command.map(() => EventQrMessage.ResetCopied())))
        : $.model,
    ResetCopied: ($) => $.evolve({ copied: false }),
  },
  view: (h, model) => {
    const { open, title, eventName, subtitle, path, statusText } = h.props;
    const origin = browserOrigin();
    const fullUrl = origin ? `${origin}${path}` : path;
    const displayUrl = origin ? `${origin.replace(/^https?:\/\//, "")}${path}` : path;

    return Dialog(h, {
      key: "event-qr-dialog",
      props: { open },
      onEmit: {
        RequestedOpen: () => EventQrMessage.OpenChanged({ open: true }),
        RequestedClose: () => EventQrMessage.OpenChanged({ open: false }),
        Settled: () => undefined,
      },
      view: (dialog) =>
        h.div.style({ display: "contents" }).children(
          dialog.portal(h.div)?.children(
            dialog.backdrop(
              h.div.attr("data-slot", "dialog-backdrop").class("fixed inset-0 z-50 bg-background/65! backdrop-blur-md"),
            ),
            dialog
              .viewport(h.div.class("fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4"))
              .children(
                dialog
                  .popup(
                    h.div
                      .attr("data-slot", "dialog-content")
                      .class(
                        "grain-card relative m-auto! flex max-h-[calc(100dvh-2rem)]! w-[min(32rem,calc(100%-2rem))]! flex-col items-center gap-6 overflow-y-auto rounded-3xl! border-0! p-8 text-center shadow-(--grain-panel-shadow)! [corner-shape:squircle] sm:p-10",
                      ),
                  )
                  .children(
                    dialog
                      .close(
                        h.button
                          .attr("data-slot", "dialog-close")
                          .attr("data-variant", "ghost")
                          .attr("aria-label", "Close QR code")
                          .class(
                            "absolute top-4 end-4 size-9 rounded-full p-0 text-muted-foreground hover:text-foreground",
                          ),
                      )
                      .children(IconX(h, { "aria-hidden": true, size: 18 })),
                    h.div
                      .class("flex flex-col items-center gap-1.5")
                      .children(
                        h.span
                          .class("font-mono text-xs tracking-[0.12em] text-muted-foreground uppercase")
                          .children(title),
                        dialog
                          .title(
                            h.h2
                              .attr("data-slot", "dialog-title")
                              .class("text-2xl font-semibold tracking-[-0.03em] sm:text-3xl"),
                          )
                          .children(eventName),
                        dialog
                          .description(
                            h.p.attr("data-slot", "dialog-description").class("text-sm text-muted-foreground"),
                          )
                          .children(subtitle),
                      ),
                    h.div
                      .class("grid place-items-center rounded-2xl border border-black/10 bg-white p-5 shadow-sm")
                      .children(
                        QrCode(h, {
                          value: fullUrl,
                          size: 280,
                          class: "size-56 sm:size-72",
                          title: `${eventName} QR code`,
                        }),
                      ),
                    h.div
                      .class("flex flex-col items-center gap-2")
                      .children(
                        h.p
                          .class(
                            "rounded-full bg-muted px-4 py-1.5 font-mono text-sm font-medium text-foreground sm:text-base",
                          )
                          .children(displayUrl),
                        statusText
                          ? h.span.class("font-mono text-xs text-muted-foreground").children(statusText)
                          : null,
                      ),
                    h.div.class("flex flex-wrap items-center justify-center gap-2").children(
                      UiButton(h, {
                        class: "h-9 px-4 text-sm",
                        onClick: EventQrMessage.ClickedCopy(),
                        children: [
                          model.copied
                            ? IconCheck(h, { "aria-hidden": true, size: 15 })
                            : IconCopy(h, { "aria-hidden": true, size: 15 }),
                          model.copied ? "Copied" : "Copy link",
                        ],
                      }),
                      UiLinkButton(h, {
                        variant: "ghost",
                        href: path,
                        target: "_blank",
                        rel: "noreferrer",
                        class: "h-9 px-3 text-sm no-underline",
                        children: ["Open page ", IconExternalLink(h, { "aria-hidden": true, size: 14 })],
                      }),
                      dialog
                        .close(
                          h.button
                            .attr("data-slot", "dialog-close")
                            .attr("data-variant", "solid")
                            .class("h-9 px-4 text-sm"),
                        )
                        .children("Done"),
                    ),
                  ),
              ),
          ),
        ),
    });
  },
});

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
                                .class("flex flex-col gap-0.5 pe-8")
                                .children(
                                  dialog
                                    .title(h.h2.attr("data-slot", "dialog-title").class("text-base font-semibold"))
                                    .children(`#${opts.photo.reference} · ${opts.photo.participantName}`),
                                  dialog
                                    .description(
                                      h.p
                                        .attr("data-slot", "dialog-description")
                                        .class("font-mono text-xs text-muted-foreground"),
                                    )
                                    .children(`${opts.photo.camera} · ${opts.photo.settings} · ${opts.photo.timeAgo}`),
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
