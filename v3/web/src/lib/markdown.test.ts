import { describe, expect, test } from "bun:test";
import { isSafeMarkdownHref, parseInlineMarkdown, parseMarkdown, resolveTermsLanguage } from "./markdown.ts";

describe("markdown parser", () => {
  test("parses headings, paragraphs, lists, blockquotes, and horizontal rules", () => {
    const md = [
      "# Terms and conditions",
      "",
      "Intro with **bold**, *italic*, `code`, and [Blikka](https://blikka.app).",
      "",
      "## 1. Personal data",
      "- First item",
      "- Second **item**",
      "",
      "1. Step one",
      "2. Step two",
      "",
      "> Jury decisions are final.",
      "",
      "---",
    ].join("\n");

    const blocks = parseMarkdown(md);

    expect(blocks).toEqual([
      { kind: "heading", level: 1, inlines: [{ kind: "text", value: "Terms and conditions" }] },
      {
        kind: "paragraph",
        inlines: [
          { kind: "text", value: "Intro with " },
          { kind: "strong", children: [{ kind: "text", value: "bold" }] },
          { kind: "text", value: ", " },
          { kind: "em", children: [{ kind: "text", value: "italic" }] },
          { kind: "text", value: ", " },
          { kind: "code", value: "code" },
          { kind: "text", value: ", and " },
          { kind: "link", label: "Blikka", href: "https://blikka.app", external: true },
          { kind: "text", value: "." },
        ],
      },
      { kind: "heading", level: 2, inlines: [{ kind: "text", value: "1. Personal data" }] },
      {
        kind: "unorderedList",
        items: [
          [{ kind: "text", value: "First item" }],
          [
            { kind: "text", value: "Second " },
            { kind: "strong", children: [{ kind: "text", value: "item" }] },
          ],
        ],
      },
      {
        kind: "orderedList",
        items: [[{ kind: "text", value: "Step one" }], [{ kind: "text", value: "Step two" }]],
      },
      { kind: "blockquote", inlines: [{ kind: "text", value: "Jury decisions are final." }] },
      { kind: "hr" },
    ]);
  });

  test("rejects unsafe link protocols and downgrades them to plain text", () => {
    expect(isSafeMarkdownHref("javascript:alert(1)")).toBeNull();
    expect(isSafeMarkdownHref("data:text/html,<script>")).toBeNull();
    expect(isSafeMarkdownHref("//evil.example")).toBeNull();
    expect(isSafeMarkdownHref("mailto:hello@blikka.app")).toEqual({ href: "mailto:hello@blikka.app", external: false });
    expect(isSafeMarkdownHref("/privacy")).toEqual({ href: "/privacy", external: false });

    expect(parseInlineMarkdown("Click [here](javascript:alert(1)) now")).toEqual([
      { kind: "text", value: "Click " },
      { kind: "text", value: "here" },
      { kind: "text", value: " now" },
    ]);
  });

  test("resolves bilingual terms with clean fallback", () => {
    expect(resolveTermsLanguage({ content_en: "English only", content_sv: "" }, "sv")).toEqual({
      language: "en",
      content: "English only",
      hasEn: true,
      hasSv: false,
      hasBoth: false,
    });

    expect(resolveTermsLanguage({ content_en: "", content_sv: "Endast svenska" }, "en")).toEqual({
      language: "sv",
      content: "Endast svenska",
      hasEn: false,
      hasSv: true,
      hasBoth: false,
    });

    expect(resolveTermsLanguage({ content_en: "English", content_sv: "Svenska" }, "sv")).toEqual({
      language: "sv",
      content: "Svenska",
      hasEn: true,
      hasSv: true,
      hasBoth: true,
    });
  });
});
