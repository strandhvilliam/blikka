import * as Match from "effect/Match";
import type * as Html from "effect/ui/html/Html";
import type { LiveSponsor, LiveTopicSponsor } from "@/api/live.ts";
import { m } from "@/paraglide/messages.js";

export type SponsorSurface = "welcome" | "finished" | "portal";

const SponsorLogoVisual = <M>(
  h: Html.H<M>,
  opts: {
    readonly name: string;
    readonly logoUrl: string | null;
    readonly darkLogoUrl: string | null;
    readonly imgClass: string;
  },
) => {
  const { name, logoUrl, darkLogoUrl, imgClass } = opts;

  if (logoUrl && darkLogoUrl) {
    return [
      h.img
        .attrs({ src: logoUrl, alt: name, loading: "lazy", decoding: "async" })
        .class(`sponsor-logo-light ${imgClass}`),
      h.img
        .attrs({ src: darkLogoUrl, alt: name, loading: "lazy", decoding: "async" })
        .class(`sponsor-logo-dark ${imgClass}`),
    ];
  }

  if (logoUrl) {
    return h.span
      .class("sponsor-logo-plate inline-flex items-center justify-center")
      .children(h.img.attrs({ src: logoUrl, alt: name, loading: "lazy", decoding: "async" }).class(imgClass));
  }

  if (darkLogoUrl) {
    return h.img.attrs({ src: darkLogoUrl, alt: name, loading: "lazy", decoding: "async" }).class(imgClass);
  }

  return h.span.class("text-sm font-medium text-foreground/85").children(name);
};

export const SponsorStrip = <M>(
  h: Html.H<M>,
  opts: {
    readonly sponsors: ReadonlyArray<LiveSponsor>;
    readonly surface: SponsorSurface;
    readonly class?: string | undefined;
  },
) => {
  const visible = opts.sponsors.filter((sponsor) =>
    Match.value(opts.surface).pipe(
      Match.when("welcome", () => sponsor.show_on_welcome),
      Match.when("finished", () => sponsor.show_on_finished),
      Match.when("portal", () => sponsor.show_on_portal),
      Match.exhaustive,
    ),
  );

  if (visible.length === 0) {
    return null;
  }

  const featured = visible.filter((sponsor) => sponsor.featured);
  const standard = visible.filter((sponsor) => !sponsor.featured);

  const renderItem = (sponsor: LiveSponsor, isFeatured: boolean) => {
    const imgClass = isFeatured
      ? "h-10 max-w-[11rem] w-auto object-contain sm:h-11"
      : "h-7 max-w-[8.5rem] w-auto object-contain sm:h-8";

    const content = h.span.class("flex flex-col items-center gap-1").children(
      SponsorLogoVisual(h, {
        name: sponsor.name,
        logoUrl: sponsor.logo_url,
        darkLogoUrl: sponsor.dark_logo_url,
        imgClass,
      }),
      sponsor.label ? h.span.class("text-[11px] leading-tight text-muted-foreground").children(sponsor.label) : null,
    );

    if (sponsor.website_url) {
      return h.a
        .key(sponsor.id)
        .attr("href", sponsor.website_url)
        .attr("target", "_blank")
        .attr("rel", "noopener noreferrer")
        .attr("aria-label", sponsor.name)
        .class(
          "inline-flex items-center justify-center rounded-xl px-2 py-1.5 no-underline transition-opacity duration-150 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border)",
        )
        .children(content);
    }

    return h.div.key(sponsor.id).class("inline-flex items-center justify-center px-2 py-1.5").children(content);
  };

  return h.section
    .attr("aria-label", m.live_sponsors())
    .class(`flex flex-col items-center gap-3 pt-2 text-center ${opts.class ?? ""}`)
    .children(
      h.p
        .class("text-[0.6875rem] font-medium tracking-[0.06em] text-muted-foreground uppercase")
        .children(m.live_sponsors()),
      featured.length > 0
        ? h.div
            .class("flex flex-wrap items-center justify-center gap-x-6 gap-y-3")
            .children(...featured.map((sponsor) => renderItem(sponsor, true)))
        : null,
      standard.length > 0
        ? h.div
            .class("flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5")
            .children(...standard.map((sponsor) => renderItem(sponsor, false)))
        : null,
    );
};

export const TopicSponsorBadge = <M>(
  h: Html.H<M>,
  opts: {
    readonly sponsor: LiveTopicSponsor | null | undefined;
    readonly compact?: boolean | undefined;
  },
) => {
  const { sponsor } = opts;

  if (!sponsor) {
    return null;
  }

  if (opts.compact) {
    return h.span
      .class("col-start-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground")
      .children(m.live_topic_sponsored_by({ name: sponsor.name }));
  }

  const badge = h.span.class("inline-flex items-center gap-2 text-xs text-muted-foreground").children(
    h.span.children(
      m.live_topic_sponsored_by({ name: sponsor.logo_url || sponsor.dark_logo_url ? "" : sponsor.name }).trim(),
    ),
    sponsor.logo_url || sponsor.dark_logo_url
      ? SponsorLogoVisual(h, {
          name: sponsor.name,
          logoUrl: sponsor.logo_url,
          darkLogoUrl: sponsor.dark_logo_url,
          imgClass: "h-4 max-w-24 w-auto object-contain",
        })
      : null,
  );

  if (sponsor.website_url) {
    return h.a
      .attr("href", sponsor.website_url)
      .attr("target", "_blank")
      .attr("rel", "noopener noreferrer")
      .class("w-fit no-underline transition-opacity hover:opacity-80")
      .children(badge);
  }

  return badge;
};
