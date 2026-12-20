import type * as Html from "effect/ui/html/Html";
import { IconArrowUpRight } from "@/components/icons.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { UiLinkButton } from "@/components/ui/kit.ts";
import { Wordmark } from "@/components/Wordmark.ts";
import { m } from "@/paraglide/messages.js";
import { AppRoute } from "@/routes/routes.ts";

const GITHUB_URL = "https://github.com/strandhvilliam/blikka";
const GITHUB_ISSUES_URL = "https://github.com/strandhvilliam/blikka/issues";
const GITHUB_LICENSE_URL = "https://github.com/strandhvilliam/blikka/blob/main/LICENSE";
const GITHUB_SELFHOST_URL = "https://github.com/strandhvilliam/blikka#readme";

const fullRollTicks = Array.from({ length: 24 }, (_, index) => index + 1);

const FOCUS_RING =
  "focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export const LandingFooter = <M>(h: Html.H<M>, signedIn: boolean) =>
  h.div.class("px-3 pb-3").children(
    h.footer
      .attr("data-slot", "landing-grain")
      .class("overflow-hidden rounded-2xl px-6 py-12 sm:px-10 lg:px-16 lg:py-16 xl:px-24")
      .children(
        h.div.class("grid grid-cols-1 gap-12 lg:grid-cols-[1.15fr_1.35fr] lg:gap-16").children(
          h.div.class("flex flex-col justify-between gap-8").children(
            h.div.children(
              h.h2
                .class(
                  "max-w-[16ch] text-[clamp(1.75rem,3vw,2.6rem)] leading-[1.06] font-normal tracking-[-0.032em] text-balance text-foreground",
                )
                .children(m.landing_footer_title()),
              h.p
                .class("mt-4 max-w-[38ch] text-sm leading-relaxed text-muted-foreground")
                .children(m.landing_footer_body()),
              h.div.class("mt-7 flex flex-wrap items-center gap-3").children(
                UiLinkButton(h, {
                  variant: "solid",
                  href: AppRoute.DashboardIndex.href(),
                  class: "h-10 px-5 text-sm no-underline",
                  children: m.landing_hero_cta_primary(),
                }),
                h.a
                  .attr("href", "mailto:hello@blikka.app")
                  .class(
                    `inline-flex h-10 items-center px-3 font-mono text-[11px] tracking-[0.06em] text-muted-foreground no-underline transition-colors hover:text-foreground ${FOCUS_RING}`,
                  )
                  .children("hello@blikka.app"),
              ),
            ),
          ),
          h.nav
            .attr("aria-label", m.landing_footer_nav_label())
            .class("grid grid-cols-2 gap-8 sm:grid-cols-3")
            .children(
              h.div.children(
                h.h3
                  .class("font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase")
                  .children(m.landing_footer_col_product()),
                h.ul
                  .class("mt-4 flex flex-col gap-3 text-sm")
                  .children(
                    h.li.children(
                      h.a
                        .attr("href", "#how-it-works")
                        .class(`text-foreground/80 no-underline transition-colors hover:text-foreground ${FOCUS_RING}`)
                        .children(m.landing_footer_link_how_it_works()),
                    ),
                    h.li.children(
                      h.a
                        .attr("href", "#stories")
                        .class(`text-foreground/80 no-underline transition-colors hover:text-foreground ${FOCUS_RING}`)
                        .children(m.landing_footer_link_stories()),
                    ),
                    h.li.children(
                      h.a
                        .attr("href", "#pricing")
                        .class(`text-foreground/80 no-underline transition-colors hover:text-foreground ${FOCUS_RING}`)
                        .children(m.landing_footer_link_pricing()),
                    ),
                  ),
              ),
              h.div.children(
                h.h3
                  .class("font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase")
                  .children(m.landing_footer_col_app()),
                h.ul.class("mt-4 flex flex-col gap-3 text-sm").children(
                  h.li.children(
                    h.a
                      .attr("href", AppRoute.DashboardIndex.href())
                      .class(`text-foreground/80 no-underline transition-colors hover:text-foreground ${FOCUS_RING}`)
                      .children(m.landing_footer_link_organizer()),
                  ),
                  h.li.children(
                    h.a
                      .attr("href", AppRoute.PortalIndex.href({ search: {} }))
                      .class(`text-foreground/80 no-underline transition-colors hover:text-foreground ${FOCUS_RING}`)
                      .children(m.landing_nav_portal()),
                  ),
                  h.li.children(
                    h.a
                      .attr("href", signedIn ? AppRoute.DashboardIndex.href() : AppRoute.Login.href())
                      .class(`text-foreground/80 no-underline transition-colors hover:text-foreground ${FOCUS_RING}`)
                      .children(signedIn ? m.landing_nav_dashboard() : m.landing_nav_sign_in()),
                  ),
                ),
              ),
              h.div.children(
                h.h3
                  .class("font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase")
                  .children(m.landing_footer_col_open_source()),
                h.ul.class("mt-4 flex flex-col gap-3 text-sm").children(
                  h.li.children(
                    h.a
                      .attrs({ href: GITHUB_URL, target: "_blank", rel: "noreferrer" })
                      .class(
                        `inline-flex items-center gap-1 text-foreground/80 no-underline transition-colors hover:text-foreground ${FOCUS_RING}`,
                      )
                      .children("GitHub", IconArrowUpRight(h, { size: 13, class: "text-muted-foreground" })),
                  ),
                  h.li.children(
                    h.a
                      .attrs({ href: GITHUB_SELFHOST_URL, target: "_blank", rel: "noreferrer" })
                      .class(
                        `inline-flex items-center gap-1 text-foreground/80 no-underline transition-colors hover:text-foreground ${FOCUS_RING}`,
                      )
                      .children(
                        m.landing_footer_link_self_hosting(),
                        IconArrowUpRight(h, { size: 13, class: "text-muted-foreground" }),
                      ),
                  ),
                  h.li.children(
                    h.a
                      .attrs({ href: GITHUB_ISSUES_URL, target: "_blank", rel: "noreferrer" })
                      .class(
                        `inline-flex items-center gap-1 text-foreground/80 no-underline transition-colors hover:text-foreground ${FOCUS_RING}`,
                      )
                      .children(
                        m.landing_footer_link_issues(),
                        IconArrowUpRight(h, { size: 13, class: "text-muted-foreground" }),
                      ),
                  ),
                  h.li.children(
                    h.a
                      .attrs({ href: GITHUB_LICENSE_URL, target: "_blank", rel: "noreferrer" })
                      .class(
                        `inline-flex items-center gap-1 text-foreground/80 no-underline transition-colors hover:text-foreground ${FOCUS_RING}`,
                      )
                      .children("AGPL-3.0", IconArrowUpRight(h, { size: 13, class: "text-muted-foreground" })),
                  ),
                ),
              ),
            ),
        ),
        h.div
          .class("mt-14 flex flex-wrap items-center justify-between gap-6 border-t border-foreground/10 pt-7")
          .children(
            h.div
              .class("flex flex-wrap items-center gap-5")
              .children(
                h.a
                  .attr("href", AppRoute.Index.href())
                  .attr("aria-label", "Blikka")
                  .class(`inline-flex items-center text-foreground no-underline ${FOCUS_RING}`)
                  .children(Wordmark(h)),
                h.span
                  .class("font-mono text-[11px] tracking-[0.08em] text-muted-foreground uppercase")
                  .children(m.landing_hero_foot_left()),
                h.div
                  .class("flex items-center gap-4 text-xs text-muted-foreground")
                  .children(
                    h.a
                      .attr("href", AppRoute.Terms.href())
                      .class(`no-underline transition-colors hover:text-foreground ${FOCUS_RING}`)
                      .children(m.legal_terms_title()),
                    h.a
                      .attr("href", AppRoute.Privacy.href())
                      .class(`no-underline transition-colors hover:text-foreground ${FOCUS_RING}`)
                      .children(m.legal_privacy_title()),
                  ),
              ),
            h.div.class("flex flex-wrap items-center gap-5").children(
              h.div.class("hidden items-center gap-3 font-mono text-[11px] sm:flex").children(
                h.span
                  .attr("aria-hidden", "true")
                  .class("inline-flex items-center gap-[3px]")
                  .children(
                    ...fullRollTicks.map((tick) =>
                      h.span
                        .key(String(tick))
                        .class(`h-2.5 w-[1.5px] rounded-[0.5px] ${tick === 24 ? "bg-safelight" : "bg-foreground/75"}`),
                    ),
                  ),
                h.span
                  .class("tabular-nums")
                  .children(
                    h.span.class("text-foreground").children("24"),
                    h.span.class("text-muted-foreground").children("/24"),
                  ),
              ),
              LanguageSelect(h, { key: "landing-footer-language", props: {} }),
            ),
          ),
      ),
  );
