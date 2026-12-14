import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { Popover } from "effect/ui/kit";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import * as View from "effect/ui/View";
import { trustedJson } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { IconCheck, IconCopy, IconExternalLink, IconLink, IconQrcode } from "@/components/icons.ts";
import { QrCode } from "@/components/QrCode.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { CopyText } from "@/components/ui/toast.ts";
import { AppRoute } from "@/routes/routes.ts";

const iconButton =
  "size-7 rounded-md p-0 text-muted-foreground hover:bg-foreground/[0.07] hover:text-foreground data-open:bg-foreground/[0.08] data-open:text-foreground";

const currentOrigin = () => globalThis.location?.origin ?? "";

const EventLinksMessage = UiSchema.TaggedEnum({
  SetLinkOpen: { open: Schema.Boolean },
  SetQrOpen: { open: Schema.Boolean },
  ClickedCopy: {},
  FinishedCopy: { copied: Schema.Boolean },
  ResetCopied: {},
});

export const EventLinks = Html.component({
  name: "EventLinks",
  props: Schema.Struct({
    competition: trustedJson<Competition>(),
    align: Schema.optional(Schema.Literals(["start", "end"])),
  }),
  model: Schema.Struct({
    linkOpen: Schema.Boolean,
    qrOpen: Schema.Boolean,
    copied: Schema.Boolean,
    copySeq: Schema.Number,
  }),
  message: EventLinksMessage,
}).make({
  init: () => ({
    linkOpen: false,
    qrOpen: false,
    copied: false,
    copySeq: 0,
  }),
  update: {
    SetLinkOpen: ($, { open }) => $.evolve({ linkOpen: open }),
    SetQrOpen: ($, { open }) => $.evolve({ qrOpen: open }),
    ClickedCopy: ($) => {
      const path = AppRoute.EventWelcome.href({ params: { slug: $.props.competition.slug }, search: {} });
      const url = currentOrigin() + path;

      return $.run(
        CopyText.make({
          text: url,
          toastTitle: "Event link copied",
          errorTitle: "Couldn't copy the event link.",
        }).pipe(Command.map((copied) => EventLinksMessage.FinishedCopy({ copied }))),
      );
    },
    FinishedCopy: ($, { copied }) => (copied ? $.evolve({ copied: true, copySeq: $.model.copySeq + 1 }) : $.model),
    ResetCopied: ($) => $.evolve({ copied: false }),
  },
  subscriptions: ({ model }) => [
    model.copied &&
      Subscription.make("reset-copied", model.copySeq, () =>
        Stream.fromEffect(Effect.sleep("1500 millis").pipe(Effect.as(EventLinksMessage.ResetCopied()))),
      ),
  ],
  view: (h, model) => {
    const { competition } = h.props;

    if (!competition.published_at) {
      return View.text("");
    }

    const align = h.props.align ?? "start";
    const path = AppRoute.EventWelcome.href({ params: { slug: competition.slug }, search: {} });
    const origin = model.linkOpen || model.qrOpen ? currentOrigin() : "";
    const displayUrl = `${origin.replace(/^https?:\/\//, "")}${path}`;

    let qrTrigger = h.button
      .attr("data-slot", "dialog-trigger")
      .attr("data-variant", "ghost")
      .attr("type", "button")
      .attr("aria-label", "Event QR code")
      .attr("title", "Event QR code")
      .class(iconButton)
      .on("click", EventLinksMessage.SetQrOpen({ open: true }));

    if (model.qrOpen) {
      qrTrigger = qrTrigger.attr("data-open", "");
    }

    return h.div.class("flex shrink-0 items-center gap-0.5").children(
      Popover(h, {
        key: "event-link-popover",
        props: {
          open: model.linkOpen,
          align,
          sideOffset: 6,
        },
        onEmit: {
          RequestedOpen: () => EventLinksMessage.SetLinkOpen({ open: true }),
          RequestedClose: () => EventLinksMessage.SetLinkOpen({ open: false }),
          Settled: () => undefined,
        },
        view: (popover) => {
          let linkTrigger = h.button
            .attr("data-slot", "popover-trigger")
            .attr("data-variant", "ghost")
            .attr("aria-label", "Event page link")
            .attr("title", "Event page link")
            .class(iconButton);

          if (model.linkOpen) {
            linkTrigger = linkTrigger.attr("data-open", "");
          }

          return h.div.style({ display: "contents" }).children(
            popover.trigger({ element: linkTrigger }).children(IconLink(h, { size: 15 })),
            popover.portal(h.div)?.children(
              popover.positioner(h.div).children(
                popover.popup(h.div.attr("data-slot", "popover-content").class("w-64 p-2")).children(
                  h.div.class("flex flex-col gap-2").children(
                    h.div
                      .class("flex flex-col gap-0.5 px-1.5 pt-0.5")
                      .children(
                        h.span
                          .class("font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase")
                          .children("Event page"),
                        h.span.class("truncate font-mono text-xs text-foreground").children(displayUrl),
                      ),
                    h.div.class("grid grid-cols-2 gap-1.5 border-t border-border/80 pt-2").children(
                      UiButton(h, {
                        class: "h-8 text-xs",
                        onClick: EventLinksMessage.ClickedCopy(),
                        children: [
                          model.copied ? IconCheck(h, { size: 14 }) : IconCopy(h, { size: 14 }),
                          model.copied ? "Copied" : "Copy link",
                        ],
                      }),
                      h.a
                        .attr("data-slot", "button")
                        .attr("data-variant", "solid")
                        .attr("href", path)
                        .attr("target", "_blank")
                        .attr("rel", "noreferrer")
                        .class("h-8 text-xs no-underline")
                        .on("click", EventLinksMessage.SetLinkOpen({ open: false }))
                        .children("Open", IconExternalLink(h, { size: 13 })),
                    ),
                  ),
                ),
              ),
            ),
          );
        },
      }),
      qrTrigger.children(IconQrcode(h, { size: 15 })),
      FormDialogView(h, {
        key: "event-qr-dialog",
        open: model.qrOpen,
        title: "Event QR code",
        description: "Participants scan it to open the event page.",
        class: "items-start",
        onOpenChange: (open) => EventLinksMessage.SetQrOpen({ open }),
        children: [
          QrCode(h, { value: origin + path, size: 240, class: "size-60 shrink-0 self-center" }),
          h.p.class("self-center font-mono text-xs wrap-anywhere text-muted-foreground").children(displayUrl),
        ],
      }),
    );
  },
});
