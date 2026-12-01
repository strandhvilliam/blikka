import { IconArrowUpRight } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { LanguageSelect } from "@/components/LanguageSelect.tsx";
import { Wordmark } from "@/components/Wordmark.tsx";
import { m } from "@/paraglide/messages.js";

const GITHUB_URL = "https://github.com/strandhvilliam/blikka";
const GITHUB_ISSUES_URL = "https://github.com/strandhvilliam/blikka/issues";
const GITHUB_LICENSE_URL = "https://github.com/strandhvilliam/blikka/blob/main/LICENSE";
const GITHUB_SELFHOST_URL = "https://github.com/strandhvilliam/blikka#readme";

const fullRollTicks = Array.from({ length: 24 }, (_, index) => index + 1);

const DARK_RING =
  "focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f3f0e8]";

export function LandingFooter({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="px-3 pb-3">
      <footer
        data-slot="landing-darkroom"
        className="overflow-hidden rounded-2xl px-6 py-12 sm:px-10 lg:px-16 lg:py-16 xl:px-24"
      >
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[1.15fr_1.35fr] lg:gap-16">
          <div className="flex flex-col justify-between gap-8">
            <div>
              <h2 className="max-w-[16ch] text-[clamp(1.75rem,3vw,2.6rem)] leading-[1.06] font-normal tracking-[-0.032em] text-balance text-[#f3f0e8]">
                {m.landing_footer_title()}
              </h2>
              <p className="mt-4 max-w-[38ch] text-sm leading-relaxed text-[#a7a49c]">{m.landing_footer_body()}</p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Button
                  data-variant="solid"
                  render={<Link to="/dashboard" />}
                  className="h-10 px-5 text-sm no-underline"
                >
                  {m.landing_hero_cta_primary()}
                </Button>
                <a
                  href="mailto:hello@blikka.app"
                  className={`inline-flex h-10 items-center px-3 font-mono text-[11px] tracking-[0.06em] text-[#a7a49c] no-underline transition-colors hover:text-[#f3f0e8] ${DARK_RING}`}
                >
                  hello@blikka.app
                </a>
              </div>
            </div>
          </div>

          <nav aria-label={m.landing_footer_nav_label()} className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            <div>
              <h3 className="font-mono text-[10px] tracking-[0.14em] text-[#8d8a82] uppercase">
                {m.landing_footer_col_product()}
              </h3>
              <ul className="mt-4 flex flex-col gap-3 text-sm">
                <li>
                  <a
                    href="#how-it-works"
                    className={`text-[#d6d3cb] no-underline transition-colors hover:text-[#f3f0e8] ${DARK_RING}`}
                  >
                    {m.landing_footer_link_how_it_works()}
                  </a>
                </li>
                <li>
                  <a
                    href="#stories"
                    className={`text-[#d6d3cb] no-underline transition-colors hover:text-[#f3f0e8] ${DARK_RING}`}
                  >
                    {m.landing_footer_link_stories()}
                  </a>
                </li>
                <li>
                  <a
                    href="#pricing"
                    className={`text-[#d6d3cb] no-underline transition-colors hover:text-[#f3f0e8] ${DARK_RING}`}
                  >
                    {m.landing_footer_link_pricing()}
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[10px] tracking-[0.14em] text-[#8d8a82] uppercase">
                {m.landing_footer_col_app()}
              </h3>
              <ul className="mt-4 flex flex-col gap-3 text-sm">
                <li>
                  <Link
                    to="/dashboard"
                    className={`text-[#d6d3cb] no-underline transition-colors hover:text-[#f3f0e8] ${DARK_RING}`}
                  >
                    {m.landing_footer_link_organizer()}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/portal"
                    className={`text-[#d6d3cb] no-underline transition-colors hover:text-[#f3f0e8] ${DARK_RING}`}
                  >
                    {m.landing_nav_portal()}
                  </Link>
                </li>
                <li>
                  <Link
                    to={signedIn ? "/dashboard" : "/login"}
                    className={`text-[#d6d3cb] no-underline transition-colors hover:text-[#f3f0e8] ${DARK_RING}`}
                  >
                    {signedIn ? m.landing_nav_dashboard() : m.landing_nav_sign_in()}
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[10px] tracking-[0.14em] text-[#8d8a82] uppercase">
                {m.landing_footer_col_open_source()}
              </h3>
              <ul className="mt-4 flex flex-col gap-3 text-sm">
                <li>
                  <a
                    href={GITHUB_URL}
                    target="_blank"
                    rel="noreferrer"
                    className={`inline-flex items-center gap-1 text-[#d6d3cb] no-underline transition-colors hover:text-[#f3f0e8] ${DARK_RING}`}
                  >
                    GitHub
                    <IconArrowUpRight aria-hidden size={13} className="text-[#8d8a82]" />
                  </a>
                </li>
                <li>
                  <a
                    href={GITHUB_SELFHOST_URL}
                    target="_blank"
                    rel="noreferrer"
                    className={`inline-flex items-center gap-1 text-[#d6d3cb] no-underline transition-colors hover:text-[#f3f0e8] ${DARK_RING}`}
                  >
                    {m.landing_footer_link_self_hosting()}
                    <IconArrowUpRight aria-hidden size={13} className="text-[#8d8a82]" />
                  </a>
                </li>
                <li>
                  <a
                    href={GITHUB_ISSUES_URL}
                    target="_blank"
                    rel="noreferrer"
                    className={`inline-flex items-center gap-1 text-[#d6d3cb] no-underline transition-colors hover:text-[#f3f0e8] ${DARK_RING}`}
                  >
                    {m.landing_footer_link_issues()}
                    <IconArrowUpRight aria-hidden size={13} className="text-[#8d8a82]" />
                  </a>
                </li>
                <li>
                  <a
                    href={GITHUB_LICENSE_URL}
                    target="_blank"
                    rel="noreferrer"
                    className={`inline-flex items-center gap-1 text-[#d6d3cb] no-underline transition-colors hover:text-[#f3f0e8] ${DARK_RING}`}
                  >
                    AGPL-3.0
                    <IconArrowUpRight aria-hidden size={13} className="text-[#8d8a82]" />
                  </a>
                </li>
              </ul>
            </div>
          </nav>
        </div>

        <div className="mt-14 flex flex-wrap items-center justify-between gap-6 border-t border-white/10 pt-7">
          <div className="flex flex-wrap items-center gap-5">
            <Link
              to="/"
              aria-label="Blikka"
              className={`inline-flex items-center text-[#f3f0e8] no-underline ${DARK_RING}`}
            >
              <Wordmark />
            </Link>
            <span className="font-mono text-[11px] tracking-[0.08em] text-[#8d8a82] uppercase">
              {m.landing_hero_foot_left()}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <div className="hidden items-center gap-3 font-mono text-[11px] sm:flex">
              <span aria-hidden className="inline-flex items-center gap-[3px]">
                {fullRollTicks.map((tick) => (
                  <span
                    key={tick}
                    className={`h-2.5 w-[1.5px] rounded-[0.5px] ${tick === 24 ? "bg-safelight" : "bg-[#f3f0e8]/75"}`}
                  />
                ))}
              </span>
              <span className="tabular-nums">
                <span className="text-[#f3f0e8]">24</span>
                <span className="text-[#8d8a82]">/24</span>
              </span>
            </div>

            <LanguageSelect />
          </div>
        </div>
      </footer>
    </div>
  );
}
