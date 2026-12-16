import * as Effect from "effect/Effect";
import * as Component from "effect/ui/Component";
import type * as Html from "effect/ui/html/Html";
import { Progress } from "effect/ui/kit";
import * as Mount from "effect/ui/Mount";
import { FormError } from "@/components/FormError.ts";
import { IconArrowLeft, IconCheck, IconX } from "@/components/icons.ts";
import { UiButton, UiLinkButton } from "@/components/ui/kit.ts";
import type { UiChild } from "@/components/ui/types.ts";
import { position } from "@/lib/format.ts";
import "@/styles/setup.css";
import { SetupPhotoPanel } from "./SetupPhotoPanel.ts";

export type SetupFrameOptions<M, C extends UiChild<M, any> = never> = {
  readonly key?: string | undefined;
  readonly labelId: string;
  readonly question: string;
  readonly hint: UiChild<M>;
  readonly progress: readonly [step: number, of: number];
  readonly exit: { readonly label: string; readonly href: string };
  readonly direction?: "forward" | "back" | undefined;
  readonly back?: M | undefined;
  readonly skip?: M | undefined;
  readonly action?: string | undefined;
  readonly completion?: { readonly title: string; readonly subtitle?: string | undefined } | undefined;
  readonly completing?: boolean | undefined;
  readonly complete: boolean;
  readonly submitting?: boolean | undefined;
  readonly error?: string | null | undefined;
  readonly onSubmit: M;
  readonly onCurtainDone?: M | undefined;
  readonly children: C;
};

const AnimateCurtain = Mount.make("SetupCurtain", {}, (element: HTMLDivElement) =>
  Effect.gen(function* () {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const preview = element.closest('[data-slot="setup"]')?.querySelector('[data-slot="setup-preview"]');
    const rect = preview?.getBoundingClientRect();

    if (rect && rect.width > 0 && rect.height > 0 && !reduced) {
      element.animate(
        [
          {
            top: `${Math.max(0, rect.top)}px`,
            right: `${Math.max(0, window.innerWidth - rect.right)}px`,
            bottom: `${Math.max(0, window.innerHeight - rect.bottom)}px`,
            left: `${Math.max(0, rect.left)}px`,
          },
          {
            top: "0.75rem",
            right: "0.75rem",
            bottom: "0.75rem",
            left: "0.75rem",
          },
        ],
        {
          duration: 520,
          easing: "cubic-bezier(0.32, 0.72, 0, 1)",
          fill: "forwards",
        },
      );
    } else {
      element.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 220,
        easing: "cubic-bezier(0.23, 1, 0.32, 1)",
        fill: "forwards",
      });
    }

    yield* Effect.sleep(reduced ? "700 millis" : "1350 millis");
  }),
);

export const SetupFrame = <M, C extends UiChild<M, any> = never>(h: Html.H<M>, opts: SetupFrameOptions<M, C>) => {
  const [step, total] = opts.progress;
  const direction = opts.direction ?? "forward";
  const submitting = Boolean(opts.submitting);
  const completing = Boolean(opts.completing && opts.completion);

  let form = h.form.attr("data-slot", "setup").attr("data-direction", direction).on("submit", opts.onSubmit);

  if (opts.key) {
    form = form.key(opts.key);
  }

  if (completing) {
    form = form.attr("data-completing", "");
  }

  const curtainMount = AnimateCurtain().pipe(
    Mount.map(() => (opts.onCurtainDone !== undefined ? opts.onCurtainDone : Component.noop)),
  );

  return form.children(
    h.header.attr("data-slot", "setup-header").children(
      UiLinkButton(h, {
        href: opts.exit.href,
        "aria-label": opts.exit.label,
        class: "no-underline",
        children: IconX(h, { "aria-hidden": true }),
      }),
      Progress(h, {
        key: "setup-progress",
        props: {
          value: step,
          max: total,
          valueText: `Step ${step} of ${total}`,
        },
        view: (progress) =>
          progress
            .root(h.div.attr("data-slot", "progress").attr("aria-label", "Setup").class("ms-auto items-center gap-3"))
            .children(
              h.span
                .attr("aria-hidden", "true")
                .attr("data-slot", "setup-ticks")
                .children(
                  ...Array.from({ length: total }, (_, index) => {
                    const state = index + 1 < step ? "done" : index + 1 === step ? "current" : "next";
                    const wasCurrent = index + 1 === (direction === "back" ? step + 1 : step - 1);
                    let tick = h.span.key(String(index)).attr("data-state", state);

                    if (wasCurrent) {
                      tick = tick.attr("data-was-current", "");
                    }

                    return tick;
                  }),
                ),
              h.span
                .attr("aria-hidden", "true")
                .class("inline-flex font-mono text-xs tabular-nums")
                .children(
                  h.span.key(String(step)).attr("data-slot", "setup-step-num").children(position(step)),
                  h.span.class("text-muted-foreground").children(`/${position(total)}`),
                ),
            ),
      }),
    ),
    h.div
      .attr("data-slot", "setup-content")
      .children(
        h.div
          .attr("data-slot", "setup-heading")
          .class("flex flex-col gap-2")
          .children(
            h.h1
              .attr("id", opts.labelId)
              .class("text-3xl font-semibold tracking-[-0.03em] text-balance lg:text-4xl")
              .children(opts.question),
            h.p.class("text-base text-pretty text-muted-foreground").children(opts.hint),
          ),
        h.div.attr("data-slot", "setup-body").class("flex flex-col gap-4").children(opts.children),
        FormError(h, opts.error),
      ),
    h.aside
      .attr("aria-label", "Photography showcase")
      .attr("data-slot", "setup-preview")
      .children(
        SetupPhotoPanel(h, {
          key: "photo-panel",
          props: { step, of: total },
        }),
      ),
    h.footer.attr("data-slot", "setup-footer").children(
      opts.back !== undefined
        ? h.span.attr("data-slot", "setup-back").children(
            UiButton(h, {
              disabled: submitting || completing,
              onClick: opts.back,
              children: [IconArrowLeft(h, { "aria-hidden": true }), "Back"],
            }),
          )
        : null,
      h.div.class("ms-auto flex gap-2").children(
        opts.skip !== undefined
          ? UiButton(h, {
              variant: "ghost",
              disabled: submitting || completing,
              onClick: opts.skip,
              children: "Skip",
            })
          : null,
        UiButton(h, {
          type: "submit",
          variant: "solid",
          disabled: submitting || completing || !opts.complete,
          children: opts.action ?? "Continue",
        }),
      ),
    ),
    completing && opts.completion
      ? h.div.attr("aria-hidden", "true").attr("data-slot", "setup-curtain").onMount(curtainMount)
      : null,
    completing && opts.completion
      ? h.div
          .attr("role", "status")
          .attr("aria-live", "polite")
          .attr("data-slot", "setup-complete")
          .children(
            h.div.class("flex flex-col items-center gap-4 text-center").children(
              h.span
                .attr("aria-hidden", "true")
                .attr("data-slot", "setup-complete-mark")
                .class("grid size-9 place-items-center rounded-full bg-foreground text-background")
                .children(IconCheck(h, { class: "size-4.5", stroke: 2.25 })),
              h.div
                .attr("data-slot", "setup-complete-copy")
                .class("flex flex-col items-center gap-2")
                .children(
                  h.p.class("text-2xl font-semibold tracking-[-0.03em] lg:text-3xl").children(opts.completion.title),
                  opts.completion.subtitle
                    ? h.span.attr("aria-hidden", "true").class("h-px w-8 bg-foreground/20")
                    : null,
                  opts.completion.subtitle
                    ? h.p.class("font-mono text-xs text-muted-foreground").children(opts.completion.subtitle)
                    : null,
                ),
            ),
          )
      : null,
  );
};
