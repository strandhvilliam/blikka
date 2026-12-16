import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as HtmlHead from "effect/ui/html/HtmlHead";
import * as UiSchema from "effect/ui/UiSchema";
import heroCamera from "@/assets/landing/hero-camera.jpg";
import { IconMenu2 } from "@/components/icons.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { SheetView } from "@/components/Sheet.ts";
import { UiButton, UiLinkButton } from "@/components/ui/kit.ts";
import { Wordmark } from "@/components/Wordmark.ts";
import { m } from "@/paraglide/messages.js";
import { AppRoute } from "@/routes/routes.ts";
import "@/styles/landing.css";
import { LandingFooter } from "./LandingFooter.ts";
import { LandingPricingSection } from "./LandingPricingSection.ts";
import { LandingProductSection } from "./LandingProductSection.ts";
import { LandingStoriesSection } from "./LandingStoriesSection.ts";
import { PartnerLogoRow } from "./PartnerLogos.ts";

const rollTicks = Array.from({ length: 24 }, (_, index) => index + 1);
const activeTicks = 4;

const LandingMessage = UiSchema.TaggedEnum({
  SetMenuOpen: { open: Schema.Boolean },
});

export const LandingPage = Html.component({
  name: "LandingPage",
  props: Schema.Struct({
    signedIn: Schema.Boolean,
  }),
  model: Schema.Struct({
    menuOpen: Schema.Boolean,
  }),
  message: LandingMessage,
}).make({
  init: () => ({ menuOpen: false }),
  update: {
    SetMenuOpen: ($, { open }) => $.evolve({ menuOpen: open }),
  },
  head: () => [
    Head.title(m.landing_meta_title()),
    HtmlHead.meta({ name: "description", content: m.landing_meta_description() }),
  ],
  view: (h, model) => {
    const { signedIn } = h.props;
    const closeMenu = LandingMessage.SetMenuOpen({ open: false });

    return h.div.class("bg-background text-foreground").children(
      h.a
        .attr("href", "#main-content")
        .class(
          "sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-foreground focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-background",
        )
        .children(m.landing_skip()),
      h.main.attr("id", "main-content").children(
        h.section.class("grid min-h-svh grid-cols-1 lg:min-h-[calc(100svh-48px)] lg:grid-cols-2").children(
          h.div
            .class("relative flex flex-col justify-between px-7 pt-7 pb-9 sm:px-11 lg:px-14 lg:py-10 xl:px-20")
            .children(
              h.div
                .attr("aria-hidden", "true")
                .attr("data-landing-enter", "telemetry")
                .class("pointer-events-none absolute inset-3 select-none")
                .children(
                  h.svg
                    .class("absolute top-0 left-0 size-[18px] text-foreground/30")
                    .attrs({ viewBox: "0 0 18 18", fill: "none" })
                    .children(h.path.attrs({ d: "M0.75 18V0.75H18", stroke: "currentColor", "stroke-width": "1.15" })),
                  h.svg
                    .class("absolute top-0 right-0 size-[18px] text-foreground/30")
                    .attrs({ viewBox: "0 0 18 18", fill: "none" })
                    .children(h.path.attrs({ d: "M0 0.75H17.25V18", stroke: "currentColor", "stroke-width": "1.15" })),
                  h.svg
                    .class("absolute bottom-0 left-0 size-[18px] text-foreground/30")
                    .attrs({ viewBox: "0 0 18 18", fill: "none" })
                    .children(h.path.attrs({ d: "M0.75 0V17.25H18", stroke: "currentColor", "stroke-width": "1.15" })),
                  h.svg
                    .class("absolute right-0 bottom-0 size-[18px] text-foreground/30")
                    .attrs({ viewBox: "0 0 18 18", fill: "none" })
                    .children(h.path.attrs({ d: "M17.25 0V17.25H0", stroke: "currentColor", "stroke-width": "1.15" })),
                  h.span.class("absolute top-0 left-1/2 h-2 w-px -translate-x-1/2 bg-foreground/18"),
                  h.span.class("absolute bottom-0 left-1/2 h-2 w-px -translate-x-1/2 bg-foreground/18"),
                  h.span.class("absolute top-1/2 left-0 h-px w-2 -translate-y-1/2 bg-foreground/18"),
                  h.span.class("absolute top-1/2 right-0 h-px w-2 -translate-y-1/2 bg-foreground/18"),
                ),
              h.header.class("relative flex min-h-9 items-center justify-between gap-4").children(
                h.a
                  .attr("href", AppRoute.Index.href())
                  .attr("aria-label", "Blikka")
                  .class(
                    "inline-flex items-center text-foreground no-underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring",
                  )
                  .children(Wordmark(h)),
                h.div.class("flex items-center gap-2 lg:hidden").children(
                  LanguageSelect(h, { key: "landing-mobile-language", props: {} }),
                  UiButton(h, {
                    variant: "ghost",
                    "aria-label": m.landing_nav_menu(),
                    onClick: LandingMessage.SetMenuOpen({ open: true }),
                    children: IconMenu2(h, { size: 20 }),
                  }),
                ),
              ),
              h.div.class("relative my-auto max-w-lg py-12 sm:py-16 lg:py-14").children(
                h.h1
                  .attr("data-landing-enter", "lead")
                  .class(
                    "max-w-[13ch] text-[clamp(2.5rem,4.6vw,3.9rem)] leading-[1.04] font-normal tracking-[-0.035em] text-balance text-foreground",
                  )
                  .children(m.landing_hero_title()),
                h.p
                  .attr("data-landing-enter", "body")
                  .class("mt-6 max-w-[46ch] text-base leading-relaxed text-muted-foreground sm:text-[17px]")
                  .children(
                    h.span.class("text-foreground").children(m.landing_hero_body_lead()),
                    " ",
                    m.landing_hero_body(),
                  ),
                h.div
                  .attr("data-landing-enter", "actions")
                  .class("mt-8 flex flex-wrap items-center gap-3")
                  .children(
                    UiLinkButton(h, {
                      variant: "solid",
                      href: AppRoute.DashboardIndex.href(),
                      class: "h-11 px-5 text-sm no-underline",
                      children: m.landing_hero_cta_primary(),
                    }),
                    UiLinkButton(h, {
                      variant: "outline",
                      href: "#pricing",
                      class: "h-11 px-5 text-sm no-underline",
                      children: m.landing_hero_cta_secondary(),
                    }),
                  ),
              ),
              h.div.class("relative pt-4 pb-2").children(PartnerLogoRow(h)),
            ),
          h.div.class("flex p-3 pt-0 lg:py-3 lg:ps-0 lg:pe-3").children(
            h.div
              .attr("data-slot", "landing-darkroom")
              .class(
                "flex w-full flex-col justify-between gap-6 overflow-hidden rounded-2xl px-6 py-6 sm:px-10 lg:px-14 lg:py-7",
              )
              .children(
                h.div.class("hidden flex-wrap items-center justify-end gap-3 lg:flex").children(
                  h.div.class("flex items-center gap-1").children(
                    UiLinkButton(h, {
                      variant: "ghost",
                      href: AppRoute.PortalIndex.href({ search: {} }),
                      class: "px-3 font-mono text-[11px] tracking-[0.12em] uppercase no-underline",
                      children: m.landing_nav_portal(),
                    }),
                    h.span
                      .attr("aria-hidden", "true")
                      .class("font-mono text-[11px] text-[#8d8a82] select-none")
                      .children("|"),
                    UiLinkButton(h, {
                      variant: "ghost",
                      href: signedIn ? AppRoute.DashboardIndex.href() : AppRoute.Login.href(),
                      class: "px-3 font-mono text-[11px] tracking-[0.12em] uppercase no-underline",
                      children: signedIn ? m.landing_nav_dashboard() : m.landing_nav_sign_in(),
                    }),
                  ),
                  LanguageSelect(h, { key: "landing-desktop-language", props: {} }),
                ),
                h.div.class("mx-auto my-auto flex w-full max-w-[min(100%,54svh)] flex-col gap-4 py-2").children(
                  h.div
                    .attr("data-slot", "landing-photo")
                    .class("aspect-square w-full overflow-hidden bg-[#181715]")
                    .children(
                      h.img
                        .attrs({
                          src: heroCamera,
                          width: "1376",
                          height: "768",
                          alt: m.landing_hero_photo_alt(),
                        })
                        .class("size-full object-cover object-center"),
                    ),
                  h.div
                    .attr("data-landing-enter", "telemetry")
                    .class(
                      "flex flex-wrap items-center justify-between gap-3 font-mono text-[11px] tracking-[0.06em] tabular-nums",
                    )
                    .children(
                      h.span
                        .class("inline-flex items-center gap-2 text-[#f3f0e8]")
                        .children(
                          h.span.attr("aria-hidden", "true").class("size-1.5 rounded-full bg-safelight"),
                          h.span("09:14:07"),
                          h.span.attr("aria-hidden", "true").class("text-[#8d8a82]").children("·"),
                          h.span.class("text-[#a7a49c]").children("SÖDERMALM, STOCKHOLM"),
                        ),
                      h.span.class("text-[#a7a49c]").children("f/2 · 1/30 · ISO 1600"),
                    ),
                ),
                h.div
                  .class(
                    "flex flex-wrap items-center justify-between gap-4 font-mono text-[11px] tracking-[0.1em] uppercase",
                  )
                  .children(
                    h.span
                      .class("flex items-center gap-2")
                      .children(
                        h.span.class("text-[#8d8a82]").children(m.landing_topic_label()),
                        h.span.attr("aria-hidden", "true").class("text-[#8d8a82]").children("·"),
                        h.span.class("text-[#f3f0e8]").children(m.landing_topic_name()),
                      ),
                    h.div.class("flex items-center gap-3").children(
                      h.span
                        .attr("aria-hidden", "true")
                        .class("inline-flex items-center gap-[3px]")
                        .children(
                          ...rollTicks.map((tick) =>
                            h.span
                              .key(String(tick))
                              .class(
                                `h-2.5 w-[1.5px] rounded-[0.5px] ${
                                  tick < activeTicks
                                    ? "bg-[#f3f0e8]"
                                    : tick === activeTicks
                                      ? "bg-safelight"
                                      : "bg-[#32312e]"
                                }`,
                              ),
                          ),
                        ),
                      h.span
                        .class("tabular-nums")
                        .children(
                          h.span.class("text-[#f3f0e8]").children("04"),
                          h.span.class("text-[#8d8a82]").children("/24"),
                        ),
                    ),
                  ),
              ),
          ),
        ),
        h.div.class("px-3").children(LandingProductSection(h, { key: "landing-product", props: {} })),
        LandingStoriesSection(h, { key: "landing-stories", props: {} }),
        LandingPricingSection(h),
      ),
      LandingFooter(h, signedIn),
      SheetView(h, {
        key: "landing-nav-sheet",
        open: model.menuOpen,
        title: m.landing_nav_menu(),
        onOpenChange: (open) => LandingMessage.SetMenuOpen({ open }),
        children: [
          h.nav
            .attr("aria-label", m.landing_nav_label())
            .class("flex flex-col gap-1")
            .children(
              h.a
                .attr("href", "#how-it-works")
                .on("click", closeMenu)
                .class(
                  "flex min-h-11 items-center rounded-xl px-3 text-base font-medium text-foreground no-underline transition-colors hover:bg-muted",
                )
                .children(m.landing_footer_link_how_it_works()),
              h.a
                .attr("href", "#stories")
                .on("click", closeMenu)
                .class(
                  "flex min-h-11 items-center rounded-xl px-3 text-base font-medium text-foreground no-underline transition-colors hover:bg-muted",
                )
                .children(m.landing_footer_link_stories()),
              h.a
                .attr("href", "#pricing")
                .on("click", closeMenu)
                .class(
                  "flex min-h-11 items-center rounded-xl px-3 text-base font-medium text-foreground no-underline transition-colors hover:bg-muted",
                )
                .children(m.landing_footer_link_pricing()),
            ),
          h.div.class("flex flex-col gap-2.5 border-t border-border pt-4").children(
            h.a
              .attr("data-slot", "button")
              .attr("data-variant", "solid")
              .attr("href", AppRoute.DashboardIndex.href())
              .on("click", closeMenu)
              .class("h-11 w-full text-sm no-underline")
              .children(m.landing_hero_cta_primary()),
            h.a
              .attr("data-slot", "button")
              .attr("data-variant", "outline")
              .attr("href", AppRoute.PortalIndex.href({ search: {} }))
              .on("click", closeMenu)
              .class("h-11 w-full text-sm no-underline")
              .children(m.landing_nav_portal()),
            h.a
              .attr("data-slot", "button")
              .attr("data-variant", "ghost")
              .attr("href", signedIn ? AppRoute.DashboardIndex.href() : AppRoute.Login.href())
              .on("click", closeMenu)
              .class("h-11 w-full text-sm no-underline")
              .children(signedIn ? m.landing_nav_dashboard() : m.landing_nav_sign_in()),
          ),
        ],
      }),
    );
  },
});
