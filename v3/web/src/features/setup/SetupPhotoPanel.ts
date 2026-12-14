import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import heroCamera from "@/assets/landing/hero-camera.jpg";
import sampleArches from "@/assets/landing/sample-arches.jpg";
import sampleFacade from "@/assets/landing/sample-facade.jpg";
import sampleStreet from "@/assets/landing/sample-street.jpg";
import sampleTram from "@/assets/landing/sample-tram.jpg";
import { position } from "@/lib/format.ts";

const photos = [
  {
    src: heroCamera,
    alt: "Photographer holding a camera on a city street",
    location: "SÖDERMALM, STOCKHOLM",
    exif: "f/2 · 1/30 · ISO 1600",
    topic: "First light",
  },
  {
    src: sampleStreet,
    alt: "Street scene in late afternoon light",
    location: "GAMLA STAN",
    exif: "f/2.8 · 1/250 · ISO 400",
    topic: "Golden hour",
  },
  {
    src: sampleTram,
    alt: "City tram passing through urban streets",
    location: "DJURGÅRDEN",
    exif: "f/4 · 1/500 · ISO 200",
    topic: "In motion",
  },
  {
    src: sampleArches,
    alt: "Architectural arches casting geometric shadows",
    location: "NORRMALM",
    exif: "f/5.6 · 1/125 · ISO 100",
    topic: "Geometry",
  },
  {
    src: sampleFacade,
    alt: "Textured building facade in crisp daylight",
    location: "VASASTAN",
    exif: "f/4 · 1/320 · ISO 200",
    topic: "Surfaces",
  },
] as const;

// Remembers the previous step's photo across route/component remounts so outgoing and incoming frames cross-dissolve.
let lastPhotoIndex: number | null = null;

const indexForStep = (step: number) => (((step - 1) % photos.length) + photos.length) % photos.length;

const RememberPhoto = Command.make("RememberSetupPhoto", { args: { index: Schema.Number } }, ({ index }) =>
  Effect.sync(() => {
    lastPhotoIndex = index;
  }).pipe(Effect.as(Component.noop)),
);

const PhotoPanelMessage = UiSchema.TaggedEnum({
  ChangedStep: { activeIndex: Schema.Number },
});

export const SetupPhotoPanel = Html.component({
  name: "SetupPhotoPanel",
  props: Schema.Struct({
    step: Schema.Number,
    of: Schema.Number,
  }),
  model: Schema.Struct({
    prevIndex: Schema.NullOr(Schema.Number),
    activeIndex: Schema.Number,
  }),
  message: PhotoPanelMessage,
}).make({
  init: ($) => {
    const activeIndex = indexForStep($.props.step);

    return $.set({ prevIndex: lastPhotoIndex, activeIndex }).run(RememberPhoto.make({ index: activeIndex }));
  },
  onPropsChange: (props, previous) => {
    const nextIndex = indexForStep(props.step);
    const prevIndex = indexForStep(previous.step);

    return nextIndex !== prevIndex ? PhotoPanelMessage.ChangedStep({ activeIndex: nextIndex }) : undefined;
  },
  update: {
    ChangedStep: ($, { activeIndex }) =>
      $.evolve({ prevIndex: $.model.activeIndex, activeIndex }).run(RememberPhoto.make({ index: activeIndex })),
  },
  view: (h, model) => {
    const photo = photos[model.activeIndex] ?? photos[0];

    const previous =
      model.prevIndex !== null && model.prevIndex !== model.activeIndex ? (photos[model.prevIndex] ?? null) : null;

    let incomingPhoto = h.div
      .key(`photo-in-${model.activeIndex}`)
      .class(
        "relative col-start-1 row-start-1 overflow-hidden rounded-md bg-muted shadow-[0_1px_2px_rgb(0_0_0/0.12),0_20px_44px_-16px_rgb(0_0_0/0.35)]",
      );

    if (previous) {
      incomingPhoto = incomingPhoto.attr("data-slot", "setup-photo-incoming");
    }

    let incomingMeta = h.div
      .key(`meta-in-${model.activeIndex}`)
      .class("col-start-1 row-start-1 flex items-center justify-between gap-2");

    if (previous) {
      incomingMeta = incomingMeta.attr("data-slot", "setup-photo-meta-incoming");
    }

    let incomingTopic = h.span.key(`topic-in-${model.activeIndex}`).class("col-start-1 row-start-1 truncate");

    if (previous) {
      incomingTopic = incomingTopic.attr("data-slot", "setup-photo-meta-incoming");
    }

    return h.div.class("flex size-full flex-col justify-between").children(
      h.div.class("mx-auto my-auto flex w-full max-w-[340px] flex-col gap-4").children(
        h.div
          .class("grid w-full place-items-center")
          .children(
            previous
              ? h.div
                  .key(`photo-out-${model.prevIndex}`)
                  .attr("aria-hidden", "true")
                  .attr("data-slot", "setup-photo-outgoing")
                  .class(
                    "relative col-start-1 row-start-1 overflow-hidden rounded-md bg-muted shadow-[0_1px_2px_rgb(0_0_0/0.12),0_20px_44px_-16px_rgb(0_0_0/0.35)]",
                  )
                  .children(
                    h.img.attr("src", previous.src).attr("alt", "").class("block max-h-[52svh] w-auto max-w-full"),
                    h.span
                      .attr("aria-hidden", "true")
                      .class(
                        "pointer-events-none absolute inset-0 rounded-md shadow-[inset_0_0_0_1px_rgb(255_255_255/0.16)]",
                      ),
                  )
              : null,
            incomingPhoto.children(
              h.img.attr("src", photo.src).attr("alt", photo.alt).class("block max-h-[52svh] w-auto max-w-full"),
              h.span
                .attr("aria-hidden", "true")
                .class(
                  "pointer-events-none absolute inset-0 rounded-md shadow-[inset_0_0_0_1px_rgb(255_255_255/0.16)]",
                ),
            ),
          ),
        h.div.class("grid w-full font-mono text-[10px] tracking-[0.06em] text-muted-foreground tabular-nums").children(
          previous
            ? h.div
                .key(`meta-out-${model.prevIndex}`)
                .attr("aria-hidden", "true")
                .attr("data-slot", "setup-photo-meta-outgoing")
                .class("col-start-1 row-start-1 flex items-center justify-between gap-2")
                .children(
                  h.span
                    .class("inline-flex min-w-0 items-center gap-1.5")
                    .children(
                      h.span.attr("aria-hidden", "true").class("size-1.5 shrink-0 rounded-full bg-safelight"),
                      h.span.class("truncate text-foreground/85").children(previous.location),
                    ),
                  h.span.class("shrink-0").children(previous.exif),
                )
            : null,
          incomingMeta.children(
            h.span
              .class("inline-flex min-w-0 items-center gap-1.5")
              .children(
                h.span.attr("aria-hidden", "true").class("size-1.5 shrink-0 rounded-full bg-safelight"),
                h.span.class("truncate text-foreground/85").children(photo.location),
              ),
            h.span.class("shrink-0").children(photo.exif),
          ),
        ),
      ),
      h.div
        .class(
          "flex items-center justify-between gap-4 font-mono text-[10px] tracking-[0.1em] text-muted-foreground uppercase tabular-nums",
        )
        .children(
          h.div
            .class("grid min-w-0")
            .children(
              previous
                ? h.span
                    .key(`topic-out-${model.prevIndex}`)
                    .attr("aria-hidden", "true")
                    .attr("data-slot", "setup-photo-meta-outgoing")
                    .class("col-start-1 row-start-1 truncate")
                    .children(
                      h.span("Topic"),
                      h.span.attr("aria-hidden", "true").class("mx-1.5 opacity-50").children("·"),
                      h.span.class("text-foreground/85").children(previous.topic),
                    )
                : null,
              incomingTopic.children(
                h.span("Topic"),
                h.span.attr("aria-hidden", "true").class("mx-1.5 opacity-50").children("·"),
                h.span.class("text-foreground/85").children(photo.topic),
              ),
            ),
          h.span
            .class("shrink-0")
            .children(h.span.class("text-foreground").children(position(h.props.step)), `/${position(h.props.of)}`),
        ),
    );
  },
});
