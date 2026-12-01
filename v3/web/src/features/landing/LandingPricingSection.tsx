import { IconArrowUpRight, IconCheck } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { m } from "@/paraglide/messages.js";

export function LandingPricingSection() {
  const plans = [
    {
      name: m.landing_pricing_free_name(),
      forWho: m.landing_pricing_free_for(),
      price: m.landing_pricing_free_price(),
      cadence: m.landing_pricing_free_cadence(),
      bullets: [m.landing_pricing_free_point_1(), m.landing_pricing_free_point_2(), m.landing_pricing_free_point_3()],
      cta: m.landing_pricing_free_cta(),
      highlighted: false,
    },
    {
      name: m.landing_pricing_club_name(),
      forWho: m.landing_pricing_club_for(),
      price: m.landing_pricing_club_price(),
      cadence: m.landing_pricing_club_cadence(),
      bullets: [m.landing_pricing_club_point_1(), m.landing_pricing_club_point_2(), m.landing_pricing_club_point_3()],
      cta: m.landing_pricing_club_cta(),
      highlighted: true,
    },
    {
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

        <div className="divide-y divide-border border-t border-border">
          {plans.map((plan) => (
            <div
              key={plan.name}
              className={`grid grid-cols-1 items-start gap-8 px-6 py-10 sm:px-10 lg:grid-cols-[1fr_1.15fr_auto] lg:items-center lg:gap-12 lg:px-16 lg:py-12 xl:px-24 ${
                plan.highlighted ? "bg-background/55" : ""
              }`}
            >
              <div>
                <h3 className="text-xl font-medium tracking-[-0.02em] text-foreground">{plan.name}</h3>
                <p className="mt-2 max-w-[28ch] text-sm leading-relaxed text-muted-foreground">{plan.forWho}</p>
              </div>

              <ul className="flex flex-col gap-2.5">
                {plan.bullets.map((bullet) => (
                  <li key={bullet} className="flex items-start gap-2.5 text-sm text-muted-foreground">
                    <IconCheck aria-hidden size={15} className="mt-0.5 shrink-0 text-foreground" />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>

              <div className="flex flex-row items-center justify-between gap-6 lg:min-w-[11rem] lg:flex-col lg:items-end lg:gap-4">
                <div className="lg:text-right">
                  <p className="text-3xl leading-none font-normal tracking-[-0.035em] text-foreground tabular-nums">
                    {plan.price}
                  </p>
                  <p className="mt-1.5 font-mono text-[11px] text-muted-foreground">{plan.cadence}</p>
                </div>

                <Button
                  data-variant={plan.highlighted ? "solid" : "outline"}
                  render={<Link to="/dashboard" />}
                  className="h-10 px-5 text-sm no-underline"
                >
                  {plan.cta}
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col justify-between gap-4 border-t border-border bg-muted/30 px-6 py-7 sm:flex-row sm:items-center sm:px-10 lg:px-16 xl:px-24">
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{m.landing_pricing_footer_note()}</p>

          <a
            href="https://github.com/strandhvilliam/blikka"
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] tracking-[0.08em] text-foreground uppercase underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground"
          >
            {m.landing_pricing_github()}
            <IconArrowUpRight aria-hidden size={13} />
          </a>
        </div>
      </section>
    </div>
  );
}
