import type * as Html from "effect/ui/html/Html";
import type { UiChild } from "./ui/types.ts";
import { type MarkdownBlock, type MarkdownInline, parseMarkdown } from "@/lib/markdown.ts";

const renderInline = <M>(h: Html.H<M>, node: MarkdownInline, key: string): UiChild<M> => {
  switch (node.kind) {
    case "text":
      return node.value;
    case "code":
      return h.code
        .key(key)
        .class("rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground")
        .children(node.value);
    case "strong":
      return h.strong
        .key(key)
        .class("font-semibold text-foreground")
        .children(...node.children.map((child, idx) => renderInline(h, child, `${key}-s-${idx}`)));
    case "em":
      return h.em
        .key(key)
        .class("italic text-foreground/85")
        .children(...node.children.map((child, idx) => renderInline(h, child, `${key}-e-${idx}`)));
    case "link": {
      let anchor = h.a
        .key(key)
        .attr("href", node.href)
        .class(
          "font-medium text-foreground underline decoration-foreground/35 underline-offset-[3px] transition-colors hover:decoration-foreground",
        );

      if (node.external) {
        anchor = anchor.attrs({ target: "_blank", rel: "noopener noreferrer" });
      }

      return anchor.children(node.label);
    }
  }
};

const renderInlines = <M>(h: Html.H<M>, nodes: ReadonlyArray<MarkdownInline>, prefix: string) =>
  nodes.map((node, index) => renderInline(h, node, `${prefix}-${index}`));

const renderBlock = <M>(h: Html.H<M>, block: MarkdownBlock, index: number, compact: boolean): UiChild<M> => {
  const key = `md-${index}`;

  switch (block.kind) {
    case "heading": {
      const content = renderInlines(h, block.inlines, key);

      if (block.level === 1) {
        return h.h1
          .key(key)
          .class(
            compact
              ? "mt-5 text-lg font-semibold tracking-[-0.02em] text-foreground first:mt-0"
              : "mt-8 text-2xl font-semibold tracking-[-0.025em] text-foreground first:mt-0 sm:text-[1.75rem]",
          )
          .children(...content);
      }

      if (block.level === 2) {
        return h.h2
          .key(key)
          .class(
            compact
              ? "mt-5 border-b border-border pb-1.5 text-[15px] font-semibold tracking-[-0.015em] text-foreground first:mt-0"
              : "mt-9 border-b border-border pb-2 text-lg font-semibold tracking-[-0.02em] text-foreground first:mt-0 sm:text-xl",
          )
          .children(...content);
      }

      if (block.level === 3) {
        return h.h3
          .key(key)
          .class(
            compact
              ? "mt-4 text-sm font-semibold tracking-[-0.01em] text-foreground first:mt-0"
              : "mt-7 text-base font-semibold tracking-[-0.01em] text-foreground first:mt-0",
          )
          .children(...content);
      }

      return h.h4
        .key(key)
        .class("mt-5 text-sm font-semibold text-foreground first:mt-0")
        .children(...content);
    }

    case "paragraph":
      return h.p
        .key(key)
        .class(
          compact
            ? "mt-2.5 text-sm leading-relaxed text-foreground/85 first:mt-0"
            : "mt-3.5 text-[0.9375rem] leading-[1.7] text-foreground/85 first:mt-0",
        )
        .children(...renderInlines(h, block.inlines, key));

    case "unorderedList":
      return h.ul
        .key(key)
        .class(
          compact
            ? "my-2.5 list-disc space-y-1.5 ps-5 text-sm leading-relaxed text-foreground/85 marker:text-muted-foreground"
            : "my-4 list-disc space-y-2 ps-5 text-[0.9375rem] leading-[1.65] text-foreground/85 marker:text-muted-foreground",
        )
        .children(
          ...block.items.map((item, itemIdx) =>
            h.li.key(`${key}-li-${itemIdx}`).children(...renderInlines(h, item, `${key}-li-${itemIdx}`)),
          ),
        );

    case "orderedList":
      return h.ol
        .key(key)
        .class(
          compact
            ? "my-2.5 list-decimal space-y-1.5 ps-5 text-sm leading-relaxed text-foreground/85 marker:font-medium marker:text-muted-foreground"
            : "my-4 list-decimal space-y-2 ps-5 text-[0.9375rem] leading-[1.65] text-foreground/85 marker:font-medium marker:text-muted-foreground",
        )
        .children(
          ...block.items.map((item, itemIdx) =>
            h.li.key(`${key}-li-${itemIdx}`).children(...renderInlines(h, item, `${key}-li-${itemIdx}`)),
          ),
        );

    case "blockquote":
      return h.blockquote
        .key(key)
        .class(
          compact
            ? "my-3 border-s-2 border-border bg-muted/40 py-1.5 ps-3.5 pe-2 text-sm leading-relaxed text-muted-foreground"
            : "my-5 border-s-2 border-border bg-muted/40 py-2 ps-4 pe-3 text-[0.9375rem] leading-relaxed text-muted-foreground",
        )
        .children(...renderInlines(h, block.inlines, key));

    case "hr":
      return h.hr.key(key).class(compact ? "my-4 border-border" : "my-8 border-border");
  }
};

export const MarkdownContent = <M>(
  h: Html.H<M>,
  opts: {
    readonly markdown: string;
    readonly variant?: "page" | "compact" | undefined;
    readonly class?: string | undefined;
  },
) => {
  const blocks = parseMarkdown(opts.markdown);
  const compact = opts.variant === "compact";

  return h.div
    .class(`max-w-none break-words ${opts.class ?? ""}`)
    .children(...blocks.map((block, index) => renderBlock(h, block, index, compact)));
};
