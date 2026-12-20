import { Dialog } from "effect/ui/kit";
import { IconChevronLeft, IconChevronRight, IconX } from "@/components/icons.ts";
import { ariaBool } from "@/components/ui/types.ts";
import { position } from "@/lib/format.ts";
import { m } from "@/paraglide/messages.js";
import {
  LightboxTrackRef,
  PortalEventMessage,
  type PortalEventModel,
  PortalEventPageDef,
  type SubmittedItem,
} from "./PortalEvent.def.ts";

export const PhotoLightboxFragment = PortalEventPageDef.fragment(
  (
    h,
    opts: {
      readonly items: ReadonlyArray<SubmittedItem>;
      readonly model: PortalEventModel;
    },
  ) => {
    const { items, model } = opts;
    const viewable = items.filter((entry) => entry.photoUrl !== null);
    const displayId = model.inspectingId ?? model.renderedId;
    const display = displayId ? (viewable.find((entry) => entry.topic.id === displayId) ?? null) : null;
    const currentIndex = display ? viewable.findIndex((entry) => entry.topic.id === display.topic.id) : -1;
    const prevItem = currentIndex > 0 ? (viewable[currentIndex - 1] ?? null) : null;

    const nextItem =
      currentIndex >= 0 && currentIndex < viewable.length - 1 ? (viewable[currentIndex + 1] ?? null) : null;

    const topicName = display ? (display.topic.name ?? m.live_topic({ n: display.topic.number })) : "";

    return Dialog(h, {
      key: "portal-photo-lightbox",
      props: { open: model.inspectingId !== null },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: () => PortalEventMessage.ClosedLightbox(),
        Settled: ({ open }) => (!open ? PortalEventMessage.SettledLightboxClose() : undefined),
      },
      view: (dialog) =>
        h.div.style({ display: "contents" }).children(
          dialog.portal(h.div)?.children(
            dialog.backdrop(h.div.attr("data-slot", "dialog-backdrop").class("bg-black!")),
            dialog.viewport(h.div.class("fixed inset-0 z-50")).children(
              dialog
                .popup(
                  h.div
                    .attr("data-slot", "dialog-content")
                    .class(
                      "fixed! inset-0! m-0! flex h-dvh! max-h-none! w-screen! max-w-none! flex-col rounded-none! border-0! bg-black! p-0! text-white shadow-none!",
                    ),
                )
                .children(
                  display
                    ? h.div.class("relative size-full").children(
                        h.div
                          .ref(LightboxTrackRef)
                          .on("scroll", ({ left }) => PortalEventMessage.ScrolledLightboxTrack({ left }))
                          .on("click", PortalEventMessage.ToggledLightboxChrome())
                          .class(
                            "flex size-full snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
                          )
                          .children(
                            ...viewable.map((entry) => {
                              const name = entry.topic.name ?? m.live_topic({ n: entry.topic.number });

                              return h.div
                                .key(entry.topic.id)
                                .class(
                                  "flex size-full shrink-0 snap-center snap-always items-center justify-center px-3",
                                )
                                .children(
                                  entry.photoUrl
                                    ? h.img
                                        .attr("src", entry.photoUrl)
                                        .attr("alt", name)
                                        .class("max-h-full max-w-full object-contain select-none")
                                    : null,
                                );
                            }),
                          ),
                        h.header
                          .class(
                            `absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-4 bg-gradient-to-b from-black/75 via-black/40 to-transparent px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6 transition-opacity duration-200 ease-(--ease-snappy) ${
                              model.chromeVisible ? "opacity-100" : "pointer-events-none opacity-0"
                            }`,
                          )
                          .children(
                            h.div
                              .class("flex min-w-0 items-baseline gap-2.5")
                              .children(
                                h.span
                                  .class("shrink-0 font-mono text-xs tracking-[0.04em] tabular-nums")
                                  .children(
                                    h.span.class("font-medium text-white").children(position(display.topic.number)),
                                    items.length > 1
                                      ? h.span
                                          .style({ display: "contents" })
                                          .children(
                                            h.span.class("mx-0.5 text-white/40").children("/"),
                                            h.span.class("text-white/60").children(position(items.length)),
                                          )
                                      : null,
                                  ),
                                dialog
                                  .title(
                                    h.h2
                                      .attr("data-slot", "dialog-title")
                                      .class("truncate text-sm! font-medium! text-white"),
                                  )
                                  .children(topicName),
                              ),
                            dialog
                              .close(
                                h.button
                                  .attr("data-slot", "dialog-close")
                                  .attr("aria-label", m.live_close())
                                  .class(
                                    "flex size-10 shrink-0 items-center justify-center rounded-full! border-0! bg-white/12! p-0! text-white! shadow-none! backdrop-blur-md transition-[scale,background-color] duration-150 ease-(--ease-snappy) active:scale-95 motion-reduce:transition-colors motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22!",
                                  ),
                              )
                              .children(IconX(h, { size: 18 })),
                          ),
                        viewable.length > 1
                          ? h.div.style({ display: "contents" }).children(
                              h.button
                                .attr("type", "button")
                                .attr("aria-label", m.portal_prev_photo())
                                .disabled(!prevItem || !model.chromeVisible)
                                .on("click", PortalEventMessage.SelectedLightboxIndex({ index: currentIndex - 1 }))
                                .class(
                                  `absolute top-1/2 left-3 z-10 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 disabled:pointer-events-none disabled:opacity-0 motion-reduce:transition-[opacity,background-color] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22 ${
                                    model.chromeVisible ? "" : "pointer-events-none opacity-0"
                                  }`,
                                )
                                .children(IconChevronLeft(h, { size: 20 })),
                              h.button
                                .attr("type", "button")
                                .attr("aria-label", m.portal_next_photo())
                                .disabled(!nextItem || !model.chromeVisible)
                                .on("click", PortalEventMessage.SelectedLightboxIndex({ index: currentIndex + 1 }))
                                .class(
                                  `absolute top-1/2 right-3 z-10 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 disabled:pointer-events-none disabled:opacity-0 motion-reduce:transition-[opacity,background-color] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22 ${
                                    model.chromeVisible ? "" : "pointer-events-none opacity-0"
                                  }`,
                                )
                                .children(IconChevronRight(h, { size: 20 })),
                              h.div
                                .class(
                                  `absolute inset-x-0 bottom-0 z-10 overflow-x-auto bg-gradient-to-t from-black/75 via-black/40 to-transparent px-4 pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] transition-opacity duration-200 ease-(--ease-snappy) [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
                                    model.chromeVisible ? "opacity-100" : "pointer-events-none opacity-0"
                                  }`,
                                )
                                .children(
                                  h.div.class("mx-auto flex w-fit items-center gap-1.5").children(
                                    ...viewable.map((entry, idx) => {
                                      const active = idx === currentIndex;
                                      const name = entry.topic.name ?? m.live_topic({ n: entry.topic.number });

                                      return h.button
                                        .key(entry.topic.id)
                                        .attr("type", "button")
                                        .attr("tabindex", model.chromeVisible ? "0" : "-1")
                                        .attr("aria-label", name)
                                        .attr("aria-pressed", ariaBool(active))
                                        .on("click", PortalEventMessage.SelectedLightboxIndex({ index: idx }))
                                        .class(
                                          `relative size-11 shrink-0 overflow-hidden rounded-lg bg-white/10 transition-[opacity,scale] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 motion-reduce:transition-opacity motion-reduce:active:scale-100 ${
                                            active
                                              ? "opacity-100 ring-2 ring-white ring-offset-2 ring-offset-black"
                                              : "opacity-45 [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-80"
                                          }`,
                                        )
                                        .children(
                                          (entry.thumbUrl ?? entry.photoUrl)
                                            ? h.img
                                                .attr("src", entry.thumbUrl ?? entry.photoUrl!)
                                                .attr("alt", "")
                                                .class("size-full object-cover")
                                            : null,
                                        );
                                    }),
                                  ),
                                ),
                            )
                          : null,
                      )
                    : null,
                ),
            ),
          ),
        ),
    });
  },
);
