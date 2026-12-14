import type * as Html from "effect/ui/html/Html";

export const Counter = <M>(h: Html.H<M>, value: number, format: (n: number) => string = String, changed = false) => {
  let root = h.span.attr("data-slot", "counter");

  if (changed) {
    root = root.attr("data-changed", "");
  }

  return root.children(h.span.key(String(value)).children(format(value)));
};
