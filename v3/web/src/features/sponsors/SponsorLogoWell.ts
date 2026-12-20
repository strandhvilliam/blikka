import * as Effect from "effect/Effect";
import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Component from "effect/ui/Component";
import type * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";
import type { SponsorLogoContentType, SponsorLogoVariant } from "@/api/sponsors.ts";
import { IconMoon, IconPhoto, IconSun, IconTrash, IconUpload } from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { SPONSOR_LOGO_ACCEPT } from "./sponsorLogo.ts";

export const BindSponsorLogoFileUrl = Mount.make(
  "SponsorLogoFileUrl",
  { args: { file: Schema.instanceOf(File) } },
  (img: HTMLImageElement, initialArgs, changes) =>
    Effect.scoped(
      Effect.gen(function* () {
        let currentFile: File | null = null;
        let activeUrl: string | null = null;

        const revoke = () => {
          if (activeUrl !== null) {
            URL.revokeObjectURL(activeUrl);
            activeUrl = null;
          }
        };

        const apply = (file: File) => {
          if (file === currentFile && activeUrl !== null) {
            return;
          }

          revoke();
          currentFile = file;
          activeUrl = URL.createObjectURL(file);
          img.src = activeUrl;
        };

        apply(initialArgs.file);

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            img.removeAttribute("src");
            revoke();
          }),
        );

        yield* Stream.runForEach(changes, ({ file }) =>
          Effect.sync(() => {
            apply(file);
          }),
        );
      }),
    ).pipe(Effect.as(Component.noop)),
);

export const SponsorLogoSlot = <M>(
  h: Html.H<M>,
  opts: {
    readonly sponsorName: string;
    readonly variant: SponsorLogoVariant;
    readonly existingUrl: string | null;
    readonly existingContentType: SponsorLogoContentType | null;
    readonly stagedFile: File | null;
    readonly stagedContentType: SponsorLogoContentType | null;
    readonly removed: boolean;
    readonly disabled: boolean;
    readonly canWrite: boolean;
    readonly onPickFile: (file: File) => M;
    readonly onRemove: M;
  },
) => {
  const {
    sponsorName,
    variant,
    existingUrl,
    existingContentType,
    stagedFile,
    stagedContentType,
    removed,
    disabled,
    canWrite,
  } = opts;

  const isDark = variant === "dark";
  const hasStaged = stagedFile !== null;
  const visibleUrl = hasStaged || removed ? null : existingUrl;
  const hasPreview = hasStaged || visibleUrl !== null;
  const contentType = hasStaged ? stagedContentType : removed ? null : existingContentType;
  const alt = `${sponsorName.trim() || "Sponsor"} (${variant} logo)`;

  const formatLabel = Match.value(contentType).pipe(
    Match.when("image/svg+xml", () => "SVG"),
    Match.when("image/png", () => "PNG"),
    Match.when("image/webp", () => "WebP"),
    Match.when("image/jpeg", () => "JPEG"),
    Match.orElse(() => null),
  );

  return h.div.class("flex flex-col gap-2.5 rounded-xl border border-border/80 bg-card p-3").children(
    h.div
      .class("flex items-center justify-between gap-2")
      .children(
        h.div
          .class("flex items-center gap-1.5 text-xs font-medium text-foreground")
          .children(
            isDark
              ? IconMoon(h, { size: 14, class: "text-muted-foreground" })
              : IconSun(h, { size: 14, class: "text-muted-foreground" }),
            isDark ? "Dark surfaces" : "Light surfaces",
            isDark ? h.span.class("font-normal text-muted-foreground").children("(optional)") : null,
          ),
        formatLabel
          ? h.span
              .class("rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground")
              .children(formatLabel)
          : null,
      ),
    h.div
      .class(
        `relative flex h-24 w-full items-center justify-center overflow-hidden rounded-lg border p-3 ${
          isDark ? "border-white/10 bg-[#141416] text-white/60" : "border-black/[0.08] bg-[#fafaf8] text-black/45"
        }`,
      )
      .children(
        hasStaged
          ? h.img
              .key(`${variant}-staged`)
              .attr("alt", alt)
              .class("max-h-full max-w-full object-contain")
              .onMount(BindSponsorLogoFileUrl({ file: stagedFile }))
          : visibleUrl
            ? h.img
                .key(`${variant}-remote`)
                .attr("src", visibleUrl)
                .attr("alt", alt)
                .class("max-h-full max-w-full object-contain")
            : h.div
                .class("flex flex-col items-center gap-1 text-center")
                .children(
                  IconPhoto(h, { size: 20, class: "opacity-60" }),
                  h.span.class("text-[11px]").children(isDark ? "Falls back to light logo" : "No logo uploaded"),
                ),
      ),
    canWrite
      ? h.div.class("flex items-center justify-between gap-2").children(
          h.label
            .class(
              `inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-page px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted ${
                disabled ? "pointer-events-none opacity-50" : ""
              }`,
            )
            .children(
              IconUpload(h, { size: 13 }),
              hasPreview ? "Replace" : "Upload logo",
              h.input
                .attrs({ type: "file", accept: SPONSOR_LOGO_ACCEPT, hidden: "" })
                .value("")
                .on("change", ({ files }) => {
                  const picked = files[0];

                  return picked ? opts.onPickFile(picked) : undefined;
                }),
            ),
          hasPreview
            ? UiButton(h, {
                type: "button",
                variant: "ghost",
                class: "h-8 px-2 text-xs text-muted-foreground hover:text-destructive",
                disabled,
                onClick: opts.onRemove,
                children: [IconTrash(h, { size: 13 }), "Remove"],
              })
            : null,
        )
      : null,
  );
};
