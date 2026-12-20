import type * as Html from "effect/ui/html/Html";
import { IconAspectRatio, IconChevronLeft, IconChevronRight } from "@/components/icons.ts";
import { ariaBool } from "@/components/ui/types.ts";
import { position } from "@/lib/format.ts";
import { m } from "@/paraglide/messages.js";
import {
  CarouselThumbRef,
  CarouselTrackRef,
  PortalEventMessage,
  PortalEventPageDef,
  type SubmittedItem,
} from "./PortalEvent.def.ts";

const EmptyViewfinder = <M>(h: Html.H<M>, opts: { readonly number: number; readonly label: string }) =>
  h.div
    .class("relative flex size-full flex-col items-center justify-center p-6")
    .children(
      h.span
        .attr("aria-hidden", "true")
        .class("absolute top-6 left-6 size-5 border-t-[1.5px] border-l-[1.5px] border-foreground/25"),
      h.span
        .attr("aria-hidden", "true")
        .class("absolute top-6 right-6 size-5 border-t-[1.5px] border-r-[1.5px] border-foreground/25"),
      h.span
        .attr("aria-hidden", "true")
        .class("absolute bottom-6 left-6 size-5 border-b-[1.5px] border-l-[1.5px] border-foreground/25"),
      h.span
        .attr("aria-hidden", "true")
        .class("absolute right-6 bottom-6 size-5 border-r-[1.5px] border-b-[1.5px] border-foreground/25"),
      h.div
        .class("flex flex-col items-center gap-2.5 text-center")
        .children(
          h.span
            .class("font-mono text-4xl leading-none font-medium tracking-[-0.03em] text-foreground/20 tabular-nums")
            .children(position(opts.number)),
          h.span.class("text-sm text-muted-foreground").children(opts.label),
        ),
    );

export const PhotoCarouselFragment = PortalEventPageDef.fragment(
  (
    h,
    opts: {
      readonly items: ReadonlyArray<SubmittedItem>;
      readonly eventClosed: boolean;
      readonly activeIndex: number;
      readonly fit: "contain" | "cover";
    },
  ) => {
    const { items, eventClosed, activeIndex, fit } = opts;
    const hasMultiple = items.length > 1;
    const safeIndex = Math.min(activeIndex, items.length - 1);
    const current = items[safeIndex]!;
    const currentName = current.topic.name ?? m.live_topic({ n: current.topic.number });

    const emptyLabel = (item: SubmittedItem) =>
      eventClosed || item.topic.status === "missed" ? m.live_missed() : m.portal_not_submitted();

    return h.div.class("flex flex-col gap-3").children(
      h.div.class("relative").children(
        h.div
          .ref(CarouselTrackRef)
          .on("scroll", ({ left }) => PortalEventMessage.ScrolledCarouselTrack({ left }))
          .class(
            "flex snap-x snap-mandatory overflow-x-auto rounded-[24px] bg-card [corner-shape:squircle] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          )
          .children(
            ...items.map((item) => {
              const topicName = item.topic.name ?? m.live_topic({ n: item.topic.number });

              let slideBtn = h.button
                .attr("type", "button")
                .class(
                  "block aspect-[4/5] w-full bg-card focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ui-ring-border) enabled:cursor-zoom-in",
                );

              if (!item.photoUrl) {
                slideBtn = slideBtn.disabled(true);
              } else {
                slideBtn = slideBtn.on("click", PortalEventMessage.OpenedLightbox({ topicId: item.topic.id }));
              }

              return h.div
                .key(item.topic.id)
                .class("w-full shrink-0 snap-center snap-always")
                .children(
                  slideBtn.children(
                    item.photoUrl
                      ? h.img
                          .attr("src", item.photoUrl)
                          .attr("alt", topicName)
                          .class(`size-full ${fit === "cover" ? "object-cover" : "object-contain"}`)
                      : EmptyViewfinder(h, { number: item.topic.number, label: emptyLabel(item) }),
                  ),
                );
            }),
          ),
        current.photoUrl
          ? h.button
              .attr("type", "button")
              .on("click", PortalEventMessage.ToggledFit())
              .class(
                "absolute top-3 right-3 flex h-8 items-center gap-1.5 rounded-full bg-black/55 px-3 text-xs font-medium text-white backdrop-blur-md transition-[scale,background-color] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 motion-reduce:transition-colors motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/75",
              )
              .children(IconAspectRatio(h, { size: 14 }), fit === "cover" ? m.live_focus_fill() : m.live_focus_fit())
          : null,
        hasMultiple
          ? h.div.style({ display: "contents" }).children(
              h.button
                .attr("type", "button")
                .attr("aria-label", m.portal_prev_photo())
                .disabled(safeIndex === 0)
                .on("click", PortalEventMessage.SelectedCarouselIndex({ index: safeIndex - 1 }))
                .class(
                  "absolute top-1/2 left-2.5 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 disabled:pointer-events-none disabled:opacity-0 motion-reduce:transition-[opacity,background-color] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/65",
                )
                .children(IconChevronLeft(h, { size: 18 })),
              h.button
                .attr("type", "button")
                .attr("aria-label", m.portal_next_photo())
                .disabled(safeIndex === items.length - 1)
                .on("click", PortalEventMessage.SelectedCarouselIndex({ index: safeIndex + 1 }))
                .class(
                  "absolute top-1/2 right-2.5 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 disabled:pointer-events-none disabled:opacity-0 motion-reduce:transition-[opacity,background-color] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/65",
                )
                .children(IconChevronRight(h, { size: 18 })),
            )
          : null,
      ),
      h.div
        .class("flex items-baseline justify-between gap-3 px-1")
        .children(
          h.span.class("truncate text-sm font-semibold text-foreground").children(currentName),
          h.span
            .class("shrink-0 font-mono text-xs tracking-[0.04em] text-muted-foreground tabular-nums")
            .children(
              h.span.class("font-medium text-foreground").children(position(current.topic.number)),
              hasMultiple
                ? h.span
                    .style({ display: "contents" })
                    .children(h.span.class("mx-0.5 text-muted-foreground/45").children("/"), position(items.length))
                : null,
            ),
        ),
      hasMultiple
        ? h.div.class("overflow-x-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden").children(
            h.div.class("mx-auto flex w-fit items-center gap-1.5 px-1").children(
              ...items.map((item, idx) => {
                const active = idx === safeIndex;
                const label = item.topic.name ?? m.live_topic({ n: item.topic.number });

                return h.button
                  .key(item.topic.id)
                  .ref(CarouselThumbRef.at(String(idx)))
                  .attr("type", "button")
                  .attr("aria-label", label)
                  .attr("aria-pressed", ariaBool(active))
                  .on("click", PortalEventMessage.SelectedCarouselIndex({ index: idx }))
                  .class(
                    `relative size-12 shrink-0 overflow-hidden rounded-lg bg-card transition-[opacity,scale] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border) active:scale-95 motion-reduce:transition-opacity motion-reduce:active:scale-100 ${
                      active
                        ? "opacity-100 ring-2 ring-foreground ring-offset-2 ring-offset-muted"
                        : "opacity-55 [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-85"
                    }`,
                  )
                  .children(
                    (item.thumbUrl ?? item.photoUrl)
                      ? h.img
                          .attr("src", item.thumbUrl ?? item.photoUrl!)
                          .attr("alt", "")
                          .class("size-full object-cover")
                      : h.div
                          .class("relative flex size-full items-center justify-center bg-card")
                          .children(
                            h.span
                              .attr("aria-hidden", "true")
                              .class("absolute top-1.5 left-1.5 size-2 border-t border-l border-foreground/25"),
                            h.span
                              .attr("aria-hidden", "true")
                              .class("absolute top-1.5 right-1.5 size-2 border-t border-r border-foreground/25"),
                            h.span
                              .attr("aria-hidden", "true")
                              .class("absolute bottom-1.5 left-1.5 size-2 border-b border-l border-foreground/25"),
                            h.span
                              .attr("aria-hidden", "true")
                              .class("absolute right-1.5 bottom-1.5 size-2 border-r border-b border-foreground/25"),
                          ),
                    h.span
                      .class(
                        "absolute right-1 bottom-1 rounded bg-black/65 px-1 py-0.5 font-mono text-[0.5625rem] leading-none text-white tabular-nums",
                      )
                      .children(position(item.topic.number)),
                  );
              }),
            ),
          )
        : null,
    );
  },
);
