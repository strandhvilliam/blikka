import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as HtmlHead from "effect/ui/html/HtmlHead";
import * as Schema from "effect/Schema";
import { IconArrowLeft } from "@/components/icons.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { MarkdownContent } from "@/components/MarkdownContent.ts";
import { Wordmark } from "@/components/Wordmark.ts";
import { BLIKKA_TERMS_VERSION, blikkaPrivacyMarkdown, blikkaTermsMarkdown } from "@/lib/blikkaTerms.ts";
import type { TermsLanguage } from "@/lib/markdown.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { AppRoute } from "@/routes/routes.ts";

const currentLanguage = (): TermsLanguage => (getLocale() === "sv" ? "sv" : "en");

export const PlatformLegalPage = Html.component({
  name: "PlatformLegalPage",
  props: Schema.Struct({
    document: Schema.Literals(["terms", "privacy"]),
  }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: () => null,
  head: ({ props }) => [
    Head.title(`${props.document === "terms" ? m.legal_terms_title() : m.legal_privacy_title()} · Blikka`),
    HtmlHead.meta({
      name: "description",
      content:
        props.document === "terms"
          ? "Terms of Service for using Blikka as a participant, juror, or organizer."
          : "Privacy Policy explaining how Blikka handles personal data and GDPR roles.",
    }),
  ],
  view: (h) => {
    const locale = currentLanguage();
    const isTerms = h.props.document === "terms";
    const markdown = isTerms ? blikkaTermsMarkdown(locale) : blikkaPrivacyMarkdown(locale);

    const navLink = (active: boolean) =>
      `inline-flex h-8 items-center rounded-md px-3 text-sm font-medium no-underline transition-colors ${
        active
          ? "bg-card text-foreground shadow-[0_1px_2px_light-dark(rgb(0_0_0/0.06),rgb(0_0_0/0.35))] ring-1 ring-black/7 dark:ring-white/10"
          : "text-muted-foreground hover:text-foreground"
      }`;

    const tabLink = (href: string, label: string, active: boolean) => {
      let anchor = h.a.attr("href", href).class(navLink(active));

      if (active) {
        anchor = anchor.attr("aria-current", "page");
      }

      return anchor.children(label);
    };

    return h.div.class("min-h-svh bg-background text-foreground").children(
      h.header
        .class("border-b border-border/80 bg-background/85 backdrop-blur-sm")
        .children(
          h.div
            .class("mx-auto flex h-14 w-full max-w-3xl items-center justify-between gap-4 px-4 sm:px-6")
            .children(
              h.a
                .attr("href", AppRoute.Index.href())
                .attr("aria-label", "Blikka")
                .class("inline-flex items-center text-foreground no-underline")
                .children(Wordmark(h)),
              LanguageSelect(h, { key: "legal-language", props: {} }),
            ),
        ),
      h.main.class("mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14").children(
        h.div.class("mb-8 flex flex-wrap items-center justify-between gap-4").children(
          h.nav
            .attr("aria-label", "Legal documents")
            .class("inline-flex items-center gap-1 rounded-lg bg-muted p-1")
            .children(
              tabLink(AppRoute.Terms.href(), m.legal_terms_title(), isTerms),
              tabLink(AppRoute.Privacy.href(), m.legal_privacy_title(), !isTerms),
            ),
          h.span
            .class("font-mono text-xs text-muted-foreground")
            .children(m.legal_version_badge({ version: BLIKKA_TERMS_VERSION })),
        ),
        h.article.children(MarkdownContent(h, { markdown, variant: "page" })),
        h.div.class("mt-12 border-t border-border pt-6").children(
          h.a
            .attr("href", AppRoute.Index.href())
            .class(
              "inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground no-underline transition-colors hover:text-foreground",
            )
            .children(IconArrowLeft(h, { size: 15 }), m.legal_back_home()),
        ),
      ),
    );
  },
});
