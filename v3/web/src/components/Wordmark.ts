import type * as Html from "effect/ui/html/Html";

export const BlikkaMark = <M>(
  h: Html.H<M>,
  opts: { readonly class?: string | undefined; readonly label?: string | undefined } = {},
) => {
  const className = `${opts.class ?? "h-4.5"} w-auto`;

  return h.svg
    .class(className)
    .attrs({
      viewBox: "0 0 358 299",
      fill: "currentColor",
      ...(opts.label ? { role: "img", "aria-label": opts.label } : { "aria-hidden": "true" }),
    })
    .children(
      h.rect.attrs({ width: "122", height: "299", rx: "51" }),
      h.rect.attrs({ x: "142", width: "216", height: "89", rx: "37" }),
      h.path.attrs({
        d: "M301 109C332.48 109 358 134.52 358 166V242C358 273.48 332.48 299 301 299H199C167.52 299 142 273.48 142 242V166C142 134.52 167.52 109 199 109H301ZM249.5 156C222.714 156 201 177.714 201 204.5C201 231.286 222.714 253 249.5 253C276.286 253 298 231.286 298 204.5C298 177.714 276.286 156 249.5 156Z",
      }),
    );
};

export const Wordmark = <M>(h: Html.H<M>, size: "sm" | "md" = "md") =>
  h.span
    .class(
      size === "sm"
        ? "flex items-center gap-1.5 font-wordmark text-[0.9375rem] leading-4"
        : "flex items-center gap-2 font-wordmark text-[1.375rem] leading-6",
    )
    .children(BlikkaMark(h, { class: size === "sm" ? "h-3" : "h-4.5" }), "blikka");
