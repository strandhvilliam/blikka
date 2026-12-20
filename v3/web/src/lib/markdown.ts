import * as Effect from "effect/Effect";
import * as Match from "effect/Match";
import * as Schema from "effect/Schema";

export type MarkdownInline =
  | { readonly kind: "text"; readonly value: string }
  | { readonly kind: "strong"; readonly children: ReadonlyArray<MarkdownInline> }
  | { readonly kind: "em"; readonly children: ReadonlyArray<MarkdownInline> }
  | { readonly kind: "code"; readonly value: string }
  | { readonly kind: "link"; readonly label: string; readonly href: string; readonly external: boolean };

export type MarkdownBlock =
  | { readonly kind: "heading"; readonly level: 1 | 2 | 3 | 4; readonly inlines: ReadonlyArray<MarkdownInline> }
  | { readonly kind: "paragraph"; readonly inlines: ReadonlyArray<MarkdownInline> }
  | { readonly kind: "unorderedList"; readonly items: ReadonlyArray<ReadonlyArray<MarkdownInline>> }
  | { readonly kind: "orderedList"; readonly items: ReadonlyArray<ReadonlyArray<MarkdownInline>> }
  | { readonly kind: "blockquote"; readonly inlines: ReadonlyArray<MarkdownInline> }
  | { readonly kind: "hr" };

export const isSafeMarkdownHref = (raw: string): { readonly href: string; readonly external: boolean } | null => {
  const trimmed = raw.trim();

  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return { href: trimmed, external: false };
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return { href: trimmed, external: true };
  }

  if (/^mailto:[^\s]+$/i.test(trimmed)) {
    return { href: trimmed, external: false };
  }

  return null;
};

const INLINE_PATTERN =
  /(`[^`]+`)|(\[([^\]]+)\]\(((?:[^()\s]+|\([^()\s]*\))+)\))|(\*\*([^*]+)\*\*)|(\*([^*\n]+)\*)|(_([^_\n]+)_)/g;

export const parseInlineMarkdown = (input: string, depth = 0): ReadonlyArray<MarkdownInline> => {
  if (!input) {
    return [];
  }

  if (depth > 3) {
    return [{ kind: "text", value: input }];
  }

  const nodes: Array<MarkdownInline> = [];
  let cursor = 0;

  for (const match of input.matchAll(INLINE_PATTERN)) {
    const start = match.index ?? 0;

    if (start > cursor) {
      nodes.push({ kind: "text", value: input.slice(cursor, start) });
    }

    const codeMatch = match[1];
    const linkMatch = match[2];
    const linkLabel = match[3];
    const linkHref = match[4];
    const strongInner = match[6];
    const emStarInner = match[8];
    const emUnderscoreInner = match[10];

    if (codeMatch !== undefined) {
      nodes.push({ kind: "code", value: codeMatch.slice(1, -1) });
    } else if (linkMatch !== undefined && linkLabel !== undefined && linkHref !== undefined) {
      const safe = isSafeMarkdownHref(linkHref);

      if (safe) {
        nodes.push({ kind: "link", label: linkLabel, href: safe.href, external: safe.external });
      } else {
        nodes.push({ kind: "text", value: linkLabel });
      }
    } else if (strongInner !== undefined) {
      nodes.push({ kind: "strong", children: parseInlineMarkdown(strongInner, depth + 1) });
    } else if (emStarInner !== undefined) {
      nodes.push({ kind: "em", children: parseInlineMarkdown(emStarInner, depth + 1) });
    } else if (emUnderscoreInner !== undefined) {
      nodes.push({ kind: "em", children: parseInlineMarkdown(emUnderscoreInner, depth + 1) });
    } else {
      nodes.push({ kind: "text", value: match[0] });
    }

    cursor = start + match[0].length;
  }

  if (cursor < input.length) {
    nodes.push({ kind: "text", value: input.slice(cursor) });
  }

  return nodes;
};

const HEADING_PATTERN = /^(#{1,4})\s+(.+?)\s*#*$/;
const HR_PATTERN = /^(?:-\s*-\s*-+|\*\s*\*\s*\*+|_\s*_\s*_+)$/;
const UNORDERED_ITEM_PATTERN = /^\s*[-*+]\s+(.+)$/;
const ORDERED_ITEM_PATTERN = /^\s*\d+\.\s+(.+)$/;
const BLOCKQUOTE_PATTERN = /^\s*>\s?(.*)$/;

const isSpecialBlockStart = (line: string): boolean =>
  HEADING_PATTERN.test(line) ||
  HR_PATTERN.test(line.trim()) ||
  UNORDERED_ITEM_PATTERN.test(line) ||
  ORDERED_ITEM_PATTERN.test(line) ||
  BLOCKQUOTE_PATTERN.test(line);

export const parseMarkdown = (source: string): ReadonlyArray<MarkdownBlock> => {
  const normalized = source.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  const blocks: Array<MarkdownBlock> = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";
    const trimmed = line.trim();

    if (!trimmed) {
      index += 1;
      continue;
    }

    if (HR_PATTERN.test(trimmed)) {
      blocks.push({ kind: "hr" });
      index += 1;
      continue;
    }

    const headingMatch = HEADING_PATTERN.exec(trimmed);

    if (headingMatch) {
      const hashes = headingMatch[1] ?? "#";
      const text = headingMatch[2] ?? "";

      const level: 1 | 2 | 3 | 4 = Match.value(hashes.length).pipe(
        Match.when(1, () => 1 as const),
        Match.when(2, () => 2 as const),
        Match.when(3, () => 3 as const),
        Match.orElse(() => 4 as const),
      );

      blocks.push({ kind: "heading", level, inlines: parseInlineMarkdown(text) });
      index += 1;
      continue;
    }

    if (BLOCKQUOTE_PATTERN.test(line)) {
      const quoteLines: Array<string> = [];

      while (index < lines.length) {
        const match = BLOCKQUOTE_PATTERN.exec(lines[index] ?? "");

        if (!match) {
          break;
        }

        quoteLines.push((match[1] ?? "").trim());
        index += 1;
      }

      const combined = quoteLines.filter(Boolean).join(" ");

      if (combined) {
        blocks.push({ kind: "blockquote", inlines: parseInlineMarkdown(combined) });
      }

      continue;
    }

    if (UNORDERED_ITEM_PATTERN.test(line)) {
      const items: Array<ReadonlyArray<MarkdownInline>> = [];

      while (index < lines.length) {
        const match = UNORDERED_ITEM_PATTERN.exec(lines[index] ?? "");

        if (!match) {
          break;
        }

        items.push(parseInlineMarkdown((match[1] ?? "").trim()));
        index += 1;
      }

      blocks.push({ kind: "unorderedList", items });
      continue;
    }

    if (ORDERED_ITEM_PATTERN.test(line)) {
      const items: Array<ReadonlyArray<MarkdownInline>> = [];

      while (index < lines.length) {
        const match = ORDERED_ITEM_PATTERN.exec(lines[index] ?? "");

        if (!match) {
          break;
        }

        items.push(parseInlineMarkdown((match[1] ?? "").trim()));
        index += 1;
      }

      blocks.push({ kind: "orderedList", items });
      continue;
    }

    const paragraphLines: Array<string> = [];

    while (index < lines.length) {
      const candidate = lines[index] ?? "";

      if (!candidate.trim() || isSpecialBlockStart(candidate)) {
        break;
      }

      paragraphLines.push(candidate.trim());
      index += 1;
    }

    if (paragraphLines.length > 0) {
      blocks.push({ kind: "paragraph", inlines: parseInlineMarkdown(paragraphLines.join(" ")) });
    }
  }

  return blocks;
};

export type TermsLanguage = "en" | "sv";

export type BilingualTerms = {
  readonly content_en: string;
  readonly content_sv: string;
};

export type ResolvedTermsLanguage = {
  readonly language: TermsLanguage;
  readonly content: string;
  readonly hasEn: boolean;
  readonly hasSv: boolean;
  readonly hasBoth: boolean;
};

export const resolveTermsLanguage = (terms: BilingualTerms, preferred: TermsLanguage): ResolvedTermsLanguage => {
  const en = terms.content_en.trim();
  const sv = terms.content_sv.trim();
  const hasEn = en.length > 0;
  const hasSv = sv.length > 0;
  const hasBoth = hasEn && hasSv;

  if (preferred === "sv" && hasSv) {
    return { language: "sv", content: sv, hasEn, hasSv, hasBoth };
  }

  if (preferred === "en" && hasEn) {
    return { language: "en", content: en, hasEn, hasSv, hasBoth };
  }

  if (hasEn) {
    return { language: "en", content: en, hasEn, hasSv, hasBoth };
  }

  return { language: "sv", content: sv, hasEn, hasSv, hasBoth };
};

export const MAX_TERMS_IMPORT_BYTES = 500 * 1024;
export const TERMS_IMPORT_ACCEPT = ".md,.markdown,.txt,text/markdown,text/plain";

export class TermsImportError extends Schema.TaggedError<TermsImportError>()("TermsImportError", {
  reason: Schema.Literals(["unsupported", "too_large", "read_failed"]),
}) {}

export const readImportedTermsFile = Effect.fn("markdown.readImportedTermsFile")(function* (file: File) {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";

  if (ext !== "md" && ext !== "markdown" && ext !== "txt") {
    return yield* new TermsImportError({ reason: "unsupported" });
  }

  if (file.size > MAX_TERMS_IMPORT_BYTES) {
    return yield* new TermsImportError({ reason: "too_large" });
  }

  return yield* Effect.tryPromise({
    try: async () => {
      const raw = await file.text();

      return raw
        .replace(/^\uFEFF/, "")
        .replace(/\r\n?/g, "\n")
        .trim();
    },
    catch: () => new TermsImportError({ reason: "read_failed" }),
  });
});
