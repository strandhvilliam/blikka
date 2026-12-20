import type * as Html from "effect/ui/html/Html";

export const OrgAvatar = <M>(
  h: Html.H<M>,
  opts: {
    readonly name: string;
    readonly avatarUrl: string | null | undefined;
    readonly class?: string | undefined;
    readonly decorative?: boolean | undefined;
  },
) => {
  const sizeClass = opts.class ?? "size-6 rounded-md text-xs";
  const initial = opts.name.trim().charAt(0).toUpperCase() || "?";

  if (opts.avatarUrl) {
    return h.span
      .attr("aria-hidden", opts.decorative === false ? undefined : "true")
      .class(
        `relative inline-flex shrink-0 overflow-hidden bg-card ring-1 ring-foreground/[0.08] ring-inset ${sizeClass}`,
      )
      .children(
        h.img
          .attrs({
            src: opts.avatarUrl,
            alt: opts.decorative === false ? opts.name : "",
            loading: "lazy",
            decoding: "async",
          })
          .class("size-full object-cover"),
      );
  }

  return h.span
    .attr("aria-hidden", "true")
    .class(
      `grid shrink-0 place-items-center bg-foreground/[0.08] font-semibold text-foreground select-none ${sizeClass}`,
    )
    .children(initial);
};
