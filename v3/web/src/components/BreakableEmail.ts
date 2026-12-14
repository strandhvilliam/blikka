import type * as Html from "effect/ui/html/Html";

// Wraps an email only after the @ or before a dot: each part is an inline block, which moves to the next line
// whole (not at a hyphen) and only breaks inside when it's wider than the line.
export const BreakableEmail = <M>(h: Html.H<M>, email: string) =>
  h.span
    .style({ display: "contents" })
    .children(
      ...email
        .split(/(?<=@)|(?=\.)/)
        .map((part, index) => h.span.key(String(index)).class("inline-block max-w-full").children(part)),
    );
