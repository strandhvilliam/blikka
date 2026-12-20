import * as Match from "effect/Match";
import type * as Html from "effect/ui/html/Html";
import type { LiveCompetition } from "@/api/live.ts";
import { IconExternalLink } from "@/components/icons.ts";
import { MarkdownContent } from "@/components/MarkdownContent.ts";
import { SheetView } from "@/components/Sheet.ts";
import { UiSegmentedControl } from "@/components/ui/kit.ts";
import { BLIKKA_TERMS_VERSION, blikkaPrivacyMarkdown, blikkaTermsMarkdown } from "@/lib/blikkaTerms.ts";
import { dateLocales } from "@/lib/locale.ts";
import { resolveTermsLanguage, type TermsLanguage } from "@/lib/markdown.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { AppRoute } from "@/routes/routes.ts";

export type TermsSheetTab = "organizer" | "blikka" | "privacy";

const formatDate = (iso: string, locale: TermsLanguage): string =>
  new Intl.DateTimeFormat(dateLocales[locale], { dateStyle: "medium" }).format(new Date(iso));

export const EntryTermsSheet = <M>(
  h: Html.H<M>,
  opts: {
    readonly open: boolean;
    readonly tab: TermsSheetTab;
    readonly languageOverride: TermsLanguage | null;
    readonly competition: LiveCompetition;
    readonly onOpenChange: (open: boolean) => M;
    readonly onPickTab: (tab: TermsSheetTab) => M;
    readonly onPickLanguage: (language: TermsLanguage) => M;
  },
) => {
  const { competition } = opts;
  const uiLocale: TermsLanguage = getLocale() === "sv" ? "sv" : "en";
  const hasOrgTerms = competition.terms !== null;
  const activeTab: TermsSheetTab = !hasOrgTerms && opts.tab === "organizer" ? "blikka" : opts.tab;

  const resolvedOrg = competition.terms
    ? resolveTermsLanguage(competition.terms, opts.languageOverride ?? uiLocale)
    : null;

  const title = Match.value(activeTab).pipe(
    Match.when("organizer", () => competition.organization.name),
    Match.when("blikka", () => m.legal_terms_title()),
    Match.when("privacy", () => m.legal_privacy_title()),
    Match.exhaustive,
  );

  const description =
    activeTab === "organizer" && competition.terms
      ? `${m.legal_event_terms_title()} · ${m.legal_version_badge({ version: String(competition.terms.version) })} · ${m.legal_updated({ date: formatDate(competition.terms.updated_at, uiLocale) })}`
      : `Blikka · ${m.legal_version_badge({ version: BLIKKA_TERMS_VERSION })}`;

  const markdown =
    activeTab === "organizer" && resolvedOrg
      ? resolvedOrg.content
      : activeTab === "blikka"
        ? blikkaTermsMarkdown(uiLocale)
        : blikkaPrivacyMarkdown(uiLocale);

  const fullPageHref = Match.value(activeTab).pipe(
    Match.when("organizer", () => AppRoute.EventTerms.href({ params: { slug: competition.slug } })),
    Match.when("blikka", () => AppRoute.Terms.href()),
    Match.when("privacy", () => AppRoute.Privacy.href()),
    Match.exhaustive,
  );

  const tabs: ReadonlyArray<{ readonly value: TermsSheetTab; readonly label: string }> = hasOrgTerms
    ? [
        { value: "organizer", label: competition.organization.name },
        { value: "blikka", label: m.legal_terms_title() },
        { value: "privacy", label: m.legal_privacy_title() },
      ]
    : [
        { value: "blikka", label: m.legal_terms_title() },
        { value: "privacy", label: m.legal_privacy_title() },
      ];

  return SheetView(h, {
    key: "entry-terms-sheet",
    open: opts.open,
    title,
    description,
    onOpenChange: opts.onOpenChange,
    children: [
      h.div.class("flex flex-col gap-3").children(
        UiSegmentedControl(h, {
          key: "entry-terms-tabs",
          value: activeTab,
          class: "w-full",
          itemClass: "min-w-0 flex-1 truncate",
          options: tabs,
          onChange: opts.onPickTab,
        }),
        activeTab === "organizer" && resolvedOrg && resolvedOrg.hasBoth
          ? h.div.class("flex justify-end").children(
              UiSegmentedControl(h, {
                key: "entry-terms-lang",
                value: resolvedOrg.language,
                "aria-label": m.live_language(),
                options: [
                  { value: "en", label: m.legal_lang_en() },
                  { value: "sv", label: m.legal_lang_sv() },
                ],
                onChange: opts.onPickLanguage,
              }),
            )
          : null,
      ),
      h.div
        .class(
          "max-h-[55svh] overflow-y-auto overscroll-contain rounded-2xl border border-border/80 bg-background/60 p-4",
        )
        .children(MarkdownContent(h, { markdown, variant: "compact" })),
      h.div.class("flex items-center justify-between gap-3 pt-1").children(
        h.a
          .attrs({ href: fullPageHref, target: "_blank", rel: "noopener noreferrer" })
          .class(
            "inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground no-underline transition-colors hover:text-foreground",
          )
          .children(m.legal_open_full_page(), IconExternalLink(h, { size: 14 })),
      ),
    ],
  });
};
