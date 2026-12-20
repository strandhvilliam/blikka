import type { UiChild } from "./ui/types.ts";
import type * as Html from "effect/ui/html/Html";
import { FormError } from "./FormError.ts";
import { UiButton } from "./ui/kit.ts";

const Saved = <M>(h: Html.H<M>) =>
  h.p
    .attr("role", "status")
    .class("flex items-center gap-2 text-sm")
    .children(h.span.attr("aria-hidden", "true").class("size-2 shrink-0 rounded-full bg-leaf"), "Saved");

export type SectionOptions<M> = {
  readonly id?: string | undefined;
  readonly title: UiChild<M>;
  readonly description?: UiChild<M> | undefined;
  readonly aside?: UiChild<M> | undefined;
  readonly hint?: UiChild<M> | undefined;
  readonly footer?: UiChild<M> | undefined;
  readonly children?: UiChild<M> | undefined;
  readonly tone?: "danger" | undefined;
};

export const Section = <M>(h: Html.H<M>, opts: SectionOptions<M>) => {
  const heading = opts.id
    ? h.h2.attr("id", opts.id).class("text-[15px] leading-6 font-semibold tracking-[-0.01em]").children(opts.title)
    : h.h2.class("text-[15px] leading-6 font-semibold tracking-[-0.01em]").children(opts.title);

  const root = opts.id ? h.section.attr("aria-labelledby", opts.id) : h.section;

  const content =
    opts.tone === "danger"
      ? h.div
          .class(
            "flex flex-wrap items-center justify-between gap-4 rounded-xl border border-destructive/30 bg-destructive/5 px-5 py-4",
          )
          .children(
            opts.children !== undefined ? h.div.class("min-w-0 flex-1").children(opts.children) : null,
            opts.footer !== undefined
              ? h.div.class("ms-auto flex shrink-0 items-center gap-3").children(opts.footer)
              : null,
          )
      : [
          opts.children !== undefined ? h.div.class("flex flex-col gap-5").children(opts.children) : null,
          opts.hint !== undefined
            ? h.p.class("text-xs leading-relaxed text-muted-foreground").children(opts.hint)
            : null,
          opts.footer !== undefined
            ? h.div.class("flex flex-wrap items-center justify-end gap-3 pt-1").children(opts.footer)
            : null,
        ];

  return root
    .class(
      "grid grid-cols-1 items-start gap-x-10 gap-y-5 border-t border-border pt-8 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]",
    )
    .children(
      h.div
        .class("flex min-w-0 flex-col gap-1.5")
        .children(
          heading,
          opts.description
            ? h.p.class("text-sm leading-relaxed text-muted-foreground").children(opts.description)
            : null,
          opts.aside ? h.div.class("pt-2").children(opts.aside) : null,
        ),
      h.div.class("@container flex min-w-0 max-w-xl flex-col gap-4").children(content),
    );
};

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
) =>
  h.form.on("submit", opts.onSubmit).children(
    Section(h, {
      id: opts.id,
      title: opts.title,
      description: opts.description,
      aside: opts.aside,
      hint: opts.hint,
      children: opts.children,
      footer: opts.canWrite
        ? [
            opts.saved ? Saved(h) : opts.error ? FormError(h, opts.error) : null,
            UiButton(h, {
              type: "submit",
              variant: "solid",
              disabled: opts.disabled,
              pending: opts.pending,
              children: "Save",
            }),
          ]
        : undefined,
    }),
  );
