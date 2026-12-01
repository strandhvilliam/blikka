import { Link } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import heroCamera from "@/assets/landing/hero-camera.jpg";
import { LanguageSelect } from "@/components/LanguageSelect.tsx";
import { Wordmark } from "@/components/Wordmark.tsx";
import { m } from "@/paraglide/messages.js";
import { LandingFooter } from "./LandingFooter.tsx";
import { LandingPricingSection } from "./LandingPricingSection.tsx";
import { LandingProductSection } from "./LandingProductSection.tsx";
import { LandingStoriesSection } from "./LandingStoriesSection.tsx";
import { PartnerLogoRow } from "./PartnerLogos.tsx";

const rollTicks = Array.from({ length: 24 }, (_, index) => index + 1);
const activeTicks = 7;

export function LandingPage({ signedIn }: { signedIn: boolean }) {
  return (
    <main className="bg-background text-foreground">
      <section className="grid min-h-[88svh] grid-cols-1 lg:grid-cols-2">
        <div className="relative flex flex-col justify-between px-7 py-7 sm:px-11 lg:px-14 lg:py-10 xl:px-20">
          <div aria-hidden data-landing-enter="telemetry" className="pointer-events-none absolute inset-3 select-none">
            <svg viewBox="0 0 18 18" className="absolute top-0 left-0 size-[18px] text-foreground/30" fill="none">
              <path d="M0.75 18V0.75H18" stroke="currentColor" strokeWidth="1.15" />
            </svg>
            <svg viewBox="0 0 18 18" className="absolute top-0 right-0 size-[18px] text-foreground/30" fill="none">
              <path d="M0 0.75H17.25V18" stroke="currentColor" strokeWidth="1.15" />
            </svg>
            <svg viewBox="0 0 18 18" className="absolute bottom-0 left-0 size-[18px] text-foreground/30" fill="none">
              <path d="M0.75 0V17.25H18" stroke="currentColor" strokeWidth="1.15" />
            </svg>
            <svg viewBox="0 0 18 18" className="absolute right-0 bottom-0 size-[18px] text-foreground/30" fill="none">
              <path d="M17.25 0V17.25H0" stroke="currentColor" strokeWidth="1.15" />
            </svg>

            <span className="absolute top-0 left-1/2 h-2 w-px -translate-x-1/2 bg-foreground/18" />
            <span className="absolute bottom-0 left-1/2 h-2 w-px -translate-x-1/2 bg-foreground/18" />
            <span className="absolute top-1/2 left-0 h-px w-2 -translate-y-1/2 bg-foreground/18" />
            <span className="absolute top-1/2 right-0 h-px w-2 -translate-y-1/2 bg-foreground/18" />
          </div>

          <header className="relative flex items-center justify-between gap-4">
            <Link
              to="/"
              aria-label="Blikka"
              className="inline-flex items-center text-foreground no-underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              <Wordmark />
            </Link>
          </header>

          <div className="relative my-auto max-w-lg py-12 sm:py-16 lg:py-14">
            <h1
              data-landing-enter="lead"
              className="max-w-[13ch] text-[clamp(2.5rem,4.6vw,3.9rem)] leading-[1.04] font-normal tracking-[-0.035em] text-balance text-foreground"
            >
              {m.landing_hero_title()}
            </h1>

            <p
              data-landing-enter="body"
              className="mt-6 max-w-[46ch] text-base leading-relaxed text-muted-foreground sm:text-[17px]"
            >
              <span className="text-foreground">{m.landing_hero_body_lead()}</span> {m.landing_hero_body()}
            </p>

            <div data-landing-enter="actions" className="mt-8 flex flex-wrap items-center gap-3">
              <Button data-variant="solid" render={<Link to="/dashboard" />} className="h-11 px-5 text-sm no-underline">
                {m.landing_hero_cta_primary()}
              </Button>
              <Button data-variant="outline" render={<a href="#pricing" />} className="h-11 px-5 text-sm no-underline">
                {m.landing_hero_cta_secondary()}
              </Button>
            </div>
          </div>

          <div className="relative pt-4">
            <PartnerLogoRow />
          </div>
        </div>

        <div className="flex p-3 pt-0 lg:py-3 lg:ps-0 lg:pe-3">
          <div
            data-slot="landing-darkroom"
            className="flex w-full flex-col justify-between gap-6 overflow-hidden rounded-2xl px-6 py-6 sm:px-10 lg:px-14 lg:py-8"
          >
            <div className="flex flex-wrap items-center justify-end gap-3">
              <div className="flex items-center gap-1">
                <Button
                  data-variant="ghost"
                  render={<Link to="/portal" />}
                  className="px-3 font-mono text-[11px] tracking-[0.12em] uppercase no-underline"
                >
                  {m.landing_nav_portal()}
                </Button>
                <span aria-hidden className="font-mono text-[11px] text-[#6b6962] select-none">
                  |
                </span>
                <Button
                  data-variant="ghost"
                  render={<Link to={signedIn ? "/dashboard" : "/login"} />}
                  className="px-3 font-mono text-[11px] tracking-[0.12em] uppercase no-underline"
                >
                  {signedIn ? m.landing_nav_dashboard() : m.landing_nav_sign_in()}
                </Button>
              </div>
              <LanguageSelect />
            </div>

            <div className="mx-auto my-auto flex w-full max-w-[min(100%,54svh)] flex-col gap-4 py-2">
              <div data-slot="landing-photo" className="aspect-square w-full overflow-hidden bg-[#181715]">
                <img
                  src={heroCamera}
                  alt={m.landing_hero_photo_alt()}
                  className="size-full object-cover object-center"
                />
              </div>

              <div
                data-landing-enter="telemetry"
                className="flex flex-wrap items-center justify-between gap-3 font-mono text-[11px] tracking-[0.06em] tabular-nums"
              >
                <span className="inline-flex items-center gap-2 text-[#f3f0e8]">
                  <span data-live aria-hidden className="size-1.5 rounded-full bg-safelight" />
                  <span>09:14:07</span>
                  <span aria-hidden className="text-[#6b6962]">
                    ·
                  </span>
                  <span className="text-[#a7a49c]">SÖDERMALM, STOCKHOLM</span>
                </span>
                <span className="text-[#a7a49c]">f/2 · 1/30 · ISO 1600</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 font-mono text-[11px] tracking-[0.1em] uppercase">
              <span className="flex items-center gap-2">
                <span className="text-[#6b6962]">{m.landing_topic_label()}</span>
                <span aria-hidden className="text-[#6b6962]">
                  ·
                </span>
                <span className="text-[#f3f0e8]">{m.landing_topic_name()}</span>
              </span>

              <div className="flex items-center gap-3">
                <span aria-hidden className="inline-flex items-center gap-[3px]">
                  {rollTicks.map((tick) => (
                    <span
                      key={tick}
                      className={`h-2.5 w-[1.5px] rounded-[0.5px] ${
                        tick < activeTicks ? "bg-[#f3f0e8]" : tick === activeTicks ? "bg-blue-hour" : "bg-[#32312e]"
                      }`}
                    />
                  ))}
                </span>
                <span className="tabular-nums">
                  <span className="text-[#f3f0e8]">07</span>
                  <span className="text-[#6b6962]">/24</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="px-3">
        <LandingProductSection />
      </div>

      <LandingStoriesSection />

      <LandingPricingSection />

      <LandingFooter signedIn={signedIn} />
    </main>
  );
}
