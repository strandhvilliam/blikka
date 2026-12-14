import type { UiChild } from "./ui/types.ts";
import type * as Html from "effect/ui/html/Html";
import { Card } from "./Card.ts";
import { FormError } from "./FormError.ts";
import { UiButton } from "./ui/kit.ts";

const Saved = <M>(h: Html.H<M>) =>
  h.p
    .attr("role", "status")
    .class("me-auto flex items-center gap-2 text-sm")
    .children(h.span.attr("aria-hidden", "true").class("size-2 shrink-0 rounded-full bg-leaf"), "Saved");

export type SectionOptions<M> = {
  readonly title: UiChild<M>;
  readonly description?: UiChild<M> | undefined;
  readonly aside?: UiChild<M> | undefined;
  readonly footer?: UiChild<M> | undefined;
  readonly children?: UiChild<M> | undefined;
  readonly tone?: "danger" | undefined;
};

export const Section = <M>(h: Html.H<M>, opts: SectionOptions<M>) =>
  Card(h, {
    class: `overflow-hidden ${opts.tone === "danger" ? "border-destructive/30" : ""}`,
    children: [
      h.div
        .class("flex flex-wrap items-start gap-x-6 gap-y-3 px-5 pt-4 pb-4")
        .children(
          h.div
            .class("flex min-w-0 flex-[1_1_16rem] flex-col gap-0.5")
            .children(
              h.h2.class("text-base font-semibold").children(opts.title),
              opts.description ? h.p.class("text-sm text-muted-foreground").children(opts.description) : null,
            ),
          opts.aside ? h.div.class("flex shrink-0 items-center gap-2").children(opts.aside) : null,
        ),
      opts.children !== undefined ? h.div.class("flex flex-col gap-4 px-5 pb-5").children(opts.children) : null,
      opts.footer !== undefined
        ? h.div
            .class(
              `flex min-h-12 flex-wrap items-center justify-end gap-3 border-t px-5 py-2.5 ${opts.tone === "danger" ? "border-destructive/20 bg-destructive/5" : "border-border bg-page"}`,
            )
            .children(opts.footer)
        : null,
    ],
  });

export const SettingsForm = <M>(
  h: Html.H<M>,
  opts: Omit<SectionOptions<M>, "footer" | "tone"> & {
    readonly canWrite: boolean;
    readonly saved: boolean;
    readonly error?: string | false | null | undefined;
    readonly hint?: UiChild<M> | undefined;
    readonly disabled: boolean;
    readonly pending?: boolean | undefined;
    readonly onSubmit: M;
  },
) => {
  const hasFooter = opts.canWrite || opts.hint !== undefined;

  return h.form.on("submit", opts.onSubmit).children(
    Section(h, {
      title: opts.title,
      description: opts.description,
      aside: opts.aside,
      children: opts.children,
      footer: hasFooter
        ? [
            opts.saved
              ? Saved(h)
              : opts.error
                ? FormError(h, opts.error, "me-auto")
                : opts.hint
                  ? h.p.class("me-auto text-sm text-muted-foreground").children(opts.hint)
                  : null,
            opts.canWrite
              ? UiButton(h, {
                  type: "submit",
                  variant: "solid",
                  disabled: opts.disabled,
                  pending: opts.pending,
                  children: "Save",
                })
              : null,
          ]
        : undefined,
    }),
  );
};
