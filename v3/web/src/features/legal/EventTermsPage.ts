import * as Cause from "effect/Cause";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { LiveCompetitionQuery } from "@/api/live.ts";
import { IconArrowLeft } from "@/components/icons.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { MarkdownContent } from "@/components/MarkdownContent.ts";
import { OrgAvatar } from "@/components/OrgAvatar.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { UiSegmentedControl } from "@/components/ui/kit.ts";
import { Wordmark } from "@/components/Wordmark.ts";
import { dateLocales } from "@/lib/locale.ts";
import { resolveTermsLanguage, type TermsLanguage } from "@/lib/markdown.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { AppRoute } from "@/routes/routes.ts";

const EventTermsMessage = UiSchema.TaggedEnum({
  PickedLanguage: { language: Schema.Literals(["en", "sv"]) },
});

const formatDate = (iso: string, locale: TermsLanguage): string =>
  new Intl.DateTimeFormat(dateLocales[locale], { dateStyle: "medium" }).format(new Date(iso));

export const EventTermsPage = Html.component({
  name: "EventTermsPage",
  props: Schema.Struct({
    slug: Schema.String,
  }),
  model: Schema.Struct({
    languageOverride: Schema.NullOr(Schema.Literals(["en", "sv"])),
  }),
  message: EventTermsMessage,
  queries: {
    competition: {
      query: LiveCompetitionQuery,
      args: ({ props }) => ({ slug: props.slug }),
    },
  },
}).make({
  init: () => ({ languageOverride: null }),
  update: {
    PickedLanguage: ($, { language }) => $.evolve({ languageOverride: language }),
  },
  head: ({ queries }) => [
    Head.title(
      AsyncResult.isSuccess(queries.competition)
        ? `${m.legal_event_terms_title()} · ${queries.competition.value.name} · Blikka`
        : `${m.legal_event_terms_title()} · Blikka`,
    ),
  ],
  view: (h, model) =>
    AsyncResult.match(h.queries.competition, {
      onInitial: () => RoutePending(h),
      onFailure: ({ cause }) => {
        const failure = Option.getOrUndefined(Cause.findErrorOption(cause));

        return failure && failure.status === 404 ? RouteNotFound(h) : RouteError(h);
      },
      onSuccess: ({ value: competition }) => {
        const uiLocale: TermsLanguage = getLocale() === "sv" ? "sv" : "en";
        const eventHref = AppRoute.EventWelcome.href({ params: { slug: competition.slug }, search: {} });

        const resolved = competition.terms
          ? resolveTermsLanguage(competition.terms, model.languageOverride ?? uiLocale)
          : null;

        return h.div.class("min-h-svh bg-background text-foreground").children(
          h.header.class("border-b border-border/80 bg-background/85 backdrop-blur-sm").children(
            h.div.class("mx-auto flex h-14 w-full max-w-3xl items-center justify-between gap-4 px-4 sm:px-6").children(
              h.a
                .attr("href", eventHref)
                .class(
                  "inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground no-underline transition-colors hover:text-foreground",
                )
                .children(IconArrowLeft(h, { size: 15 }), m.legal_back_event()),
              LanguageSelect(h, { key: "event-terms-language", props: {} }),
            ),
          ),
          h.main.class("mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14").children(
            h.div.class("mb-8 flex flex-wrap items-start justify-between gap-4 border-b border-border pb-6").children(
              h.div.class("flex min-w-0 items-center gap-3.5").children(
                OrgAvatar(h, {
                  name: competition.organization.name,
                  avatarUrl: competition.organization.avatar_url,
                  class: "size-11 shrink-0 rounded-xl text-base [corner-shape:squircle]",
                }),
                h.div
                  .class("flex min-w-0 flex-col gap-0.5")
                  .children(
                    h.p
                      .class("text-xs font-medium text-muted-foreground")
                      .children(`${competition.organization.name} · ${competition.name}`),
                    h.h1
                      .class("text-xl font-semibold tracking-[-0.02em] text-foreground sm:text-2xl")
                      .children(m.legal_event_terms_title()),
                    competition.terms
                      ? h.p
                          .class("font-mono text-xs text-muted-foreground")
                          .children(
                            `${m.legal_version_badge({ version: String(competition.terms.version) })} · ${m.legal_updated({ date: formatDate(competition.terms.updated_at, uiLocale) })}`,
                          )
                      : null,
                  ),
              ),
              resolved && resolved.hasBoth
                ? UiSegmentedControl(h, {
                    key: "event-terms-doc-lang",
                    value: resolved.language,
                    "aria-label": m.live_language(),
                    options: [
                      { value: "en", label: m.legal_lang_en() },
                      { value: "sv", label: m.legal_lang_sv() },
                    ],
                    onChange: (language) => EventTermsMessage.PickedLanguage({ language }),
                  })
                : null,
            ),
            resolved
              ? h.article.children(MarkdownContent(h, { markdown: resolved.content, variant: "page" }))
              : h.p
                  .class("rounded-2xl border border-border bg-muted/40 px-5 py-6 text-sm text-muted-foreground")
                  .children(m.legal_event_terms_empty()),
            h.div
              .class(
                "mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6 text-sm text-muted-foreground",
              )
              .children(
                h.div
                  .class("flex flex-wrap items-center gap-x-4 gap-y-1")
                  .children(
                    h.span(m.legal_also_applies()),
                    h.div
                      .class("flex items-center gap-3")
                      .children(
                        h.a
                          .attr("href", AppRoute.Terms.href())
                          .class(
                            "font-medium text-foreground underline decoration-foreground/30 underline-offset-3 hover:decoration-foreground",
                          )
                          .children(m.legal_terms_title()),
                        h.a
                          .attr("href", AppRoute.Privacy.href())
                          .class(
                            "font-medium text-foreground underline decoration-foreground/30 underline-offset-3 hover:decoration-foreground",
                          )
                          .children(m.legal_privacy_title()),
                      ),
                  ),
                h.a
                  .attr("href", AppRoute.Index.href())
                  .attr("aria-label", "Blikka")
                  .class("inline-flex items-center text-foreground/70 no-underline hover:text-foreground")
                  .children(Wordmark(h)),
              ),
          ),
        );
      },
    }),
});
