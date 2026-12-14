import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { Dialog } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { IconArrowsMaximize, IconCheck, IconCopy, IconExternalLink, IconX } from "@/components/icons.ts";
import { QrCode } from "@/components/QrCode.ts";
import { UiButton, UiLinkButton } from "@/components/ui/kit.ts";
import { CopyText } from "@/components/ui/toast.ts";

const browserOrigin = () => globalThis.location?.origin ?? "";

const ResetCopiedTimer = Command.make("event/ResetExpandableQrCopied", { mode: "switch" }, () =>
  Effect.sleep("1500 millis"),
);

const ExpandableQrMessage = UiSchema.TaggedEnum({
  SetExpanded: { open: Schema.Boolean },
  ClickedCopy: {},
  FinishedCopy: { ok: Schema.Boolean },
  ResetCopied: {},
});

export const ExpandableQrCard = Html.component({
  name: "ExpandableQrCard",
  props: Schema.Struct({
    eventName: Schema.String,
    subtitle: Schema.optional(Schema.String),
    path: Schema.String,
    statusBadge: Schema.optional(Schema.String),
    label: Schema.optional(Schema.String),
    className: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({
    expanded: Schema.Boolean,
    copied: Schema.Boolean,
  }),
  message: ExpandableQrMessage,
}).make({
  init: () => ({
    expanded: false,
    copied: false,
  }),
  update: {
    SetExpanded: ($, { open }) => $.evolve({ expanded: open }),
    ClickedCopy: ($) => {
      const origin = browserOrigin();
      const fullUrl = origin ? `${origin}${$.props.path}` : $.props.path;

      return $.run(
        CopyText.make({
          text: fullUrl,
          toastTitle: "Event link copied",
          errorTitle: "Couldn't copy the event link.",
        }).pipe(Command.map((ok) => ExpandableQrMessage.FinishedCopy({ ok }))),
      );
    },
    FinishedCopy: ($, { ok }) =>
      ok
        ? $.evolve({ copied: true }).run(
            ResetCopiedTimer.make().pipe(Command.map(() => ExpandableQrMessage.ResetCopied())),
          )
        : $.model,
    ResetCopied: ($) => $.evolve({ copied: false }),
  },
  view: (h, model) => {
    const { eventName, subtitle, path, statusBadge } = h.props;
    const label = h.props.label ?? "Join & upload";
    const className = h.props.className ?? "";
    const origin = browserOrigin();
    const fullUrl = origin ? `${origin}${path}` : path;
    const displayUrl = origin ? `${origin.replace(/^https?:\/\//, "")}${path}` : path;

    return h.div.style({ display: "contents" }).children(
      h.div
        .class(`flex flex-col justify-between gap-4 rounded-2xl border border-border/80 bg-card p-5 ${className}`)
        .children(
          h.div.class("flex items-start justify-between gap-3").children(
            h.div
              .class("flex min-w-0 flex-col gap-0.5")
              .children(
                h.span.class("text-xs font-medium text-muted-foreground").children(label),
                h.span.class("truncate font-mono text-xs text-foreground").children(displayUrl),
              ),
            UiButton(h, {
              variant: "ghost",
              "aria-label": "Expand QR code",
              class: "h-7 shrink-0 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground",
              onClick: ExpandableQrMessage.SetExpanded({ open: true }),
              children: [IconArrowsMaximize(h, { "aria-hidden": true, size: 14 }), "Expand"],
            }),
          ),
          h.div.class("flex items-center gap-4").children(
            h.button
              .attr("type", "button")
              .attr("aria-label", "Expand QR code for screen")
              .on("click", ExpandableQrMessage.SetExpanded({ open: true }))
              .class(
                "group relative grid size-24 shrink-0 cursor-pointer place-items-center rounded-xl border border-border/80 bg-white p-2 transition-[transform,box-shadow] duration-150 ease-out hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.98]",
              )
              .children(
                QrCode(h, { value: fullUrl, size: 80, title: `${eventName} QR code` }),
                h.span
                  .attr("aria-hidden", "true")
                  .class(
                    "pointer-events-none absolute inset-0 grid place-items-center rounded-xl bg-black/45 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100",
                  )
                  .children(IconArrowsMaximize(h, { size: 18 })),
              ),
            h.div.class("flex min-w-0 flex-1 flex-col gap-2").children(
              h.p
                .class("text-xs leading-relaxed text-muted-foreground")
                .children("Click the code to show it full screen on a projector or TV."),
              h.div.class("flex flex-wrap items-center gap-1.5").children(
                UiButton(h, {
                  class: "h-7 px-2.5 text-xs",
                  onClick: ExpandableQrMessage.ClickedCopy(),
                  children: [
                    model.copied
                      ? IconCheck(h, { "aria-hidden": true, size: 13 })
                      : IconCopy(h, { "aria-hidden": true, size: 13 }),
                    model.copied ? "Copied" : "Copy link",
                  ],
                }),
                UiLinkButton(h, {
                  variant: "ghost",
                  href: path,
                  target: "_blank",
                  rel: "noreferrer",
                  class: "h-7 px-2 text-xs text-muted-foreground no-underline hover:text-foreground",
                  children: ["Open", IconExternalLink(h, { "aria-hidden": true, size: 12 })],
                }),
              ),
            ),
          ),
        ),
      Dialog(h, {
        key: "expandable-qr-dialog",
        props: { open: model.expanded },
        onEmit: {
          RequestedOpen: () => ExpandableQrMessage.SetExpanded({ open: true }),
          RequestedClose: () => ExpandableQrMessage.SetExpanded({ open: false }),
          Settled: () => undefined,
        },
        view: (dialog) =>
          h.div.style({ display: "contents" }).children(
            dialog.portal(h.div)?.children(
              dialog.backdrop(
                h.div
                  .attr("data-slot", "dialog-backdrop")
                  .class("fixed inset-0 z-50 bg-background/60! backdrop-blur-md"),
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
                            .attr("aria-label", "Close expanded QR code")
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
                            .children(label),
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
                            .children(subtitle ?? "Scan with your phone camera to open the event page."),
                        ),
                      h.div
                        .class("grid place-items-center rounded-2xl border border-black/10 bg-white p-5 shadow-sm")
                        .children(
                          QrCode(h, {
                            value: fullUrl,
                            size: 280,
                            class: "size-56 sm:size-72",
                            title: `${eventName} full-screen QR code`,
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
                          statusBadge
                            ? h.span.class("font-mono text-xs text-muted-foreground").children(statusBadge)
                            : null,
                        ),
                      h.div.class("flex flex-wrap items-center justify-center gap-2").children(
                        UiButton(h, {
                          class: "h-9 px-4 text-sm",
                          onClick: ExpandableQrMessage.ClickedCopy(),
                          children: [
                            model.copied
                              ? IconCheck(h, { "aria-hidden": true, size: 15 })
                              : IconCopy(h, { "aria-hidden": true, size: 15 }),
                            model.copied ? "Copied" : "Copy link",
                          ],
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
      }),
    );
  },
});
