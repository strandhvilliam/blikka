import { useEffect, useState } from "react";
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

export function SetupPhotoPanel({ step, of }: { step: number; of: number }) {
  const activeIndex = (step - 1) % photos.length;
  const [prevIndex] = useState(() => lastPhotoIndex);

  useEffect(() => {
    lastPhotoIndex = activeIndex;
  }, [activeIndex]);

  const photo = photos[activeIndex] ?? photos[0];
  const previous = prevIndex !== null && prevIndex !== activeIndex ? photos[prevIndex] : null;

  return (
    <div className="flex size-full flex-col justify-between">
      <div className="mx-auto my-auto flex w-full max-w-[340px] flex-col gap-4">
        <div className="grid w-full place-items-center">
          {previous && (
            <div
              aria-hidden
              data-slot="setup-photo-outgoing"
              className="relative col-start-1 row-start-1 overflow-hidden rounded-md bg-muted shadow-[0_1px_2px_rgb(0_0_0/0.12),0_20px_44px_-16px_rgb(0_0_0/0.35)]"
            >
              <img src={previous.src} alt="" className="block max-h-[52svh] w-auto max-w-full" />
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0 rounded-md shadow-[inset_0_0_0_1px_rgb(255_255_255/0.16)]"
              />
            </div>
          )}

          <div
            data-slot={previous ? "setup-photo-incoming" : undefined}
            className="relative col-start-1 row-start-1 overflow-hidden rounded-md bg-muted shadow-[0_1px_2px_rgb(0_0_0/0.12),0_20px_44px_-16px_rgb(0_0_0/0.35)]"
          >
            <img src={photo.src} alt={photo.alt} className="block max-h-[52svh] w-auto max-w-full" />
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-md shadow-[inset_0_0_0_1px_rgb(255_255_255/0.16)]"
            />
          </div>
        </div>

        <div className="grid w-full font-mono text-[10px] tracking-[0.06em] text-muted-foreground tabular-nums">
          {previous && (
            <div
              aria-hidden
              data-slot="setup-photo-meta-outgoing"
              className="col-start-1 row-start-1 flex items-center justify-between gap-2"
            >
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-safelight" />
                <span className="truncate text-foreground/85">{previous.location}</span>
              </span>
              <span className="shrink-0">{previous.exif}</span>
            </div>
          )}

          <div
            data-slot={previous ? "setup-photo-meta-incoming" : undefined}
            className="col-start-1 row-start-1 flex items-center justify-between gap-2"
          >
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-safelight" />
              <span className="truncate text-foreground/85">{photo.location}</span>
            </span>
            <span className="shrink-0">{photo.exif}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 font-mono text-[10px] tracking-[0.1em] text-muted-foreground uppercase tabular-nums">
        <div className="grid min-w-0">
          {previous && (
            <span aria-hidden data-slot="setup-photo-meta-outgoing" className="col-start-1 row-start-1 truncate">
              <span>Topic</span>
              <span aria-hidden className="mx-1.5 opacity-50">
                ·
              </span>
              <span className="text-foreground/85">{previous.topic}</span>
            </span>
          )}

          <span
            data-slot={previous ? "setup-photo-meta-incoming" : undefined}
            className="col-start-1 row-start-1 truncate"
          >
            <span>Topic</span>
            <span aria-hidden className="mx-1.5 opacity-50">
              ·
            </span>
            <span className="text-foreground/85">{photo.topic}</span>
          </span>
        </div>
        <span className="shrink-0">
          <span className="text-foreground">{position(step)}</span>/{position(of)}
        </span>
      </div>
    </div>
  );
}
