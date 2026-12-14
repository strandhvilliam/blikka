import type * as Html from "effect/ui/html/Html";
import { IconCheck } from "@/components/icons.ts";
import { UiLinkButton } from "@/components/ui/kit.ts";
import { m } from "@/paraglide/messages.js";
import { AppRoute } from "@/routes/routes.ts";

export const LandingPricingSection = <M>(h: Html.H<M>) => {
  const plans = [
    {
      id: "free",
      name: m.landing_pricing_free_name(),
      forWho: m.landing_pricing_free_for(),
      price: m.landing_pricing_free_price(),
      cadence: m.landing_pricing_free_cadence(),
      bullets: [m.landing_pricing_free_point_1(), m.landing_pricing_free_point_2(), m.landing_pricing_free_point_3()],
      cta: m.landing_pricing_free_cta(),
      highlighted: false,
    },
    {
      id: "club",
      name: m.landing_pricing_club_name(),
      forWho: m.landing_pricing_club_for(),
      price: m.landing_pricing_club_price(),
      cadence: m.landing_pricing_club_cadence(),
      bullets: [m.landing_pricing_club_point_1(), m.landing_pricing_club_point_2(), m.landing_pricing_club_point_3()],
      cta: m.landing_pricing_club_cta(),
      highlighted: true,
    },
    {
      id: "marathon",
      name: m.landing_pricing_marathon_name(),
      forWho: m.landing_pricing_marathon_for(),
      price: m.landing_pricing_marathon_price(),
      cadence: m.landing_pricing_marathon_cadence(),
      bullets: [
        m.landing_pricing_marathon_point_1(),
        m.landing_pricing_marathon_point_2(),
        m.landing_pricing_marathon_point_3(),
      ],
      cta: m.landing_pricing_marathon_cta(),
      highlighted: false,
    },
  ];

  return h.div
    .attr("id", "pricing")
    .class("px-3 pb-16")
    .children(
      h.section.class("overflow-hidden rounded-2xl border border-border bg-card").children(
        h.div
          .class("px-6 py-14 sm:px-10 lg:px-16 lg:py-20 xl:px-24")
          .children(
            h.h2
              .class(
                "max-w-[18ch] text-[clamp(1.85rem,3.2vw,2.85rem)] leading-[1.06] font-normal tracking-[-0.032em] text-balance text-foreground",
              )
              .children(m.landing_pricing_title()),
            h.p
              .class("mt-5 max-w-[48ch] text-base leading-relaxed text-muted-foreground sm:text-[17px]")
              .children(m.landing_pricing_body()),
          ),
        h.div
          .class(
            "grid grid-cols-1 divide-y divide-border border-t border-border lg:grid-cols-[1.08fr_1fr_1.08fr] lg:divide-x lg:divide-y-0",
          )
          .children(
            ...plans.map((plan, index) => {
              const edgePadding =
                index === 0
                  ? "px-6 sm:px-10 lg:ps-16 lg:pe-10 xl:ps-24 xl:pe-12"
                  : index === plans.length - 1
                    ? "px-6 sm:px-10 lg:ps-10 lg:pe-16 xl:ps-12 xl:pe-24"
                    : "px-6 sm:px-10 lg:px-10 xl:px-12";

              return h.div
                .key(plan.id)
                .class(
                  `flex flex-col justify-between gap-10 py-10 lg:py-14 ${edgePadding} ${
                    plan.highlighted ? "bg-muted/35" : ""
                  }`,
                )
                .children(
                  h.div.class("flex flex-col").children(
                    h.div
                      .class(
                        "flex items-center gap-2 font-mono text-[11px] tracking-[0.08em] text-muted-foreground tabular-nums",
                      )
                      .children(
                        h.span(`0${index + 1}`),
                        plan.highlighted
                          ? h.span.attr("aria-hidden", "true").class("size-1.5 rounded-full bg-safelight")
                          : null,
                      ),
                    h.h3.class("mt-4 text-xl font-medium tracking-[-0.02em] text-foreground").children(plan.name),
                    h.p
                      .class("mt-2 min-h-[2.75rem] max-w-[30ch] text-sm leading-relaxed text-muted-foreground")
                      .children(plan.forWho),
                    h.div
                      .class("mt-7 border-t border-border/80 pt-7")
                      .children(
                        h.p
                          .class(
                            "text-[2.65rem] leading-none font-normal tracking-[-0.04em] text-foreground tabular-nums",
                          )
                          .children(plan.price),
                        h.p.class("mt-2 font-mono text-[11px] text-muted-foreground").children(plan.cadence),
                      ),
                    h.ul.class("mt-7 flex flex-col gap-3").children(
                      ...plan.bullets.map((bullet) =>
                        h.li
                          .key(bullet)
                          .class("flex items-start gap-2.5 text-sm text-muted-foreground")
                          .children(
                            IconCheck(h, { size: 15, class: "mt-0.5 shrink-0 text-foreground" }),
                            h.span(bullet),
                          ),
                      ),
                    ),
                  ),
                  UiLinkButton(h, {
                    variant: plan.highlighted ? "solid" : "outline",
                    href: `${AppRoute.DashboardIndex.href()}#plan-${plan.id}`,
                    class: "h-11 w-full text-sm no-underline",
                    children: plan.cta,
                  }),
                );
            }),
          ),
      ),
    );
};
