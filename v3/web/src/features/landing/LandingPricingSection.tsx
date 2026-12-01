import { IconCheck } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { m } from "@/paraglide/messages.js";

export function LandingPricingSection() {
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

  return (
    <div id="pricing" className="px-3 pb-16">
      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="px-6 py-14 sm:px-10 lg:px-16 lg:py-20 xl:px-24">
          <h2 className="max-w-[18ch] text-[clamp(1.85rem,3.2vw,2.85rem)] leading-[1.06] font-normal tracking-[-0.032em] text-balance text-foreground">
            {m.landing_pricing_title()}
          </h2>
          <p className="mt-5 max-w-[48ch] text-base leading-relaxed text-muted-foreground sm:text-[17px]">
            {m.landing_pricing_body()}
          </p>
        </div>

        <div className="grid grid-cols-1 divide-y divide-border border-t border-border lg:grid-cols-[1.08fr_1fr_1.08fr] lg:divide-x lg:divide-y-0">
          {plans.map((plan, index) => {
            const edgePadding =
              index === 0
                ? "px-6 sm:px-10 lg:ps-16 lg:pe-10 xl:ps-24 xl:pe-12"
                : index === plans.length - 1
                  ? "px-6 sm:px-10 lg:ps-10 lg:pe-16 xl:ps-12 xl:pe-24"
                  : "px-6 sm:px-10 lg:px-10 xl:px-12";

            return (
              <div
                key={plan.id}
                className={`flex flex-col justify-between gap-10 py-10 lg:py-14 ${edgePadding} ${
                  plan.highlighted ? "bg-muted/35" : ""
                }`}
              >
                <div className="flex flex-col">
                  <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.08em] text-muted-foreground tabular-nums">
                    <span>0{index + 1}</span>
                    {plan.highlighted ? <span aria-hidden className="size-1.5 rounded-full bg-safelight" /> : null}
                  </div>

                  <h3 className="mt-4 text-xl font-medium tracking-[-0.02em] text-foreground">{plan.name}</h3>
                  <p className="mt-2 min-h-[2.75rem] max-w-[30ch] text-sm leading-relaxed text-muted-foreground">
                    {plan.forWho}
                  </p>

                  <div className="mt-7 border-t border-border/80 pt-7">
                    <p className="text-[2.65rem] leading-none font-normal tracking-[-0.04em] text-foreground tabular-nums">
                      {plan.price}
                    </p>
                    <p className="mt-2 font-mono text-[11px] text-muted-foreground">{plan.cadence}</p>
                  </div>

                  <ul className="mt-7 flex flex-col gap-3">
                    {plan.bullets.map((bullet) => (
                      <li key={bullet} className="flex items-start gap-2.5 text-sm text-muted-foreground">
                        <IconCheck aria-hidden size={15} className="mt-0.5 shrink-0 text-foreground" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Button
                  data-variant={plan.highlighted ? "solid" : "outline"}
                  render={<Link to="/dashboard" hash={`plan-${plan.id}`} />}
                  className="h-11 w-full text-sm no-underline"
                >
                  {plan.cta}
                </Button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
