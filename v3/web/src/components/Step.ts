import type { UiChild } from "./ui/types.ts";
import type * as Html from "effect/ui/html/Html";
import { FormError } from "./FormError.ts";
import { UiButton } from "./ui/kit.ts";

export const Steps = <M>(h: Html.H<M>, progress: readonly [step: number, of: number]) => {
  const [step, total] = progress;
  const pct = total > 0 ? Math.round((step / total) * 100) : 0;

  return h.div
    .attr("role", "progressbar")
    .attr("aria-label", `Step ${step} of ${total}`)
    .attr("aria-valuemin", "0")
    .attr("aria-valuemax", String(total))
    .attr("aria-valuenow", String(step))
    .attr("data-slot", "progress")
    .class("w-full")
    .children(
      h.div
        .attr("data-slot", "progress-track")
        .class("h-1 w-full overflow-hidden rounded-full bg-muted")
        .children(
          h.div
            .attr("data-slot", "progress-indicator")
            .class("h-full rounded-full bg-foreground transition-[width] duration-200")
            .style({ width: `${pct}%` }),
        ),
    );
};

export const StepView = <M, C extends UiChild<M, any> = never>(
  h: Html.H<M>,
  opts: {
    readonly id: string;
    readonly question: string;
    readonly greeting?: string | undefined;
    readonly hint: UiChild<M>;
    readonly progress?: readonly [step: number, of: number] | undefined;
    readonly action?: string | undefined;
    readonly complete: boolean;
    readonly submitting?: boolean | undefined;
    readonly error?: string | null | undefined;
    readonly onSubmit: M;
    readonly onSkip?: M | undefined;
    readonly onBack?: M | undefined;
    readonly children: C;
  },
) =>
  h.form
    .class("flex flex-col gap-6")
    .on("submit", opts.onSubmit)
    .children(
      opts.progress ? Steps(h, opts.progress) : null,
      h.div
        .class("flex flex-col gap-2")
        .children(
          opts.greeting ? h.p.class("text-muted-foreground").children(opts.greeting) : null,
          h.h1.attr("id", opts.id).class("text-2xl font-semibold").children(opts.question),
          h.p.class("text-sm text-balance text-muted-foreground").children(opts.hint),
        ),
      opts.children,
      h.div.class("flex flex-col gap-2").children(
        UiButton(h, {
          type: "submit",
          variant: "solid",
          disabled: Boolean(opts.submitting) || !opts.complete,
          pending: opts.submitting,
          children: opts.action ?? "Continue",
        }),
        opts.onSkip !== undefined
          ? UiButton(h, { disabled: opts.submitting, onClick: opts.onSkip, children: "Skip" })
          : null,
        opts.onBack !== undefined
          ? UiButton(h, { disabled: opts.submitting, onClick: opts.onBack, children: "Back" })
          : null,
      ),
      FormError(h, opts.error),
    );
