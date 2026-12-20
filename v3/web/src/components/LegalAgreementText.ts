import type * as Html from "effect/ui/html/Html";
import { m } from "@/paraglide/messages.js";

const LINK_CLASS =
  "underline decoration-muted-foreground/45 underline-offset-3 transition-colors hover:text-foreground hover:decoration-foreground";

export const LegalAgreementNotice = <M>(
  h: Html.H<M>,
  opts?: {
    readonly align?: "center" | "left" | undefined;
    readonly class?: string | undefined;
    readonly translated?: boolean | undefined;
  },
) => {
  const translated = opts?.translated ?? true;
  const alignClass = opts?.align === "left" ? "text-left" : "text-center";

  return h.p.class(`${alignClass} text-xs text-balance text-muted-foreground ${opts?.class ?? ""}`).children(
    translated ? `${m.legal_agreeing_prefix()} ` : "By continuing, you agree to Blikka's ",
    h.a
      .attr("href", "/terms")
      .class(LINK_CLASS)
      .children(translated ? m.legal_terms_link() : "Terms of Service"),
    translated ? ` ${m.legal_agreeing_and()} ` : " and ",
    h.a
      .attr("href", "/privacy")
      .class(LINK_CLASS)
      .children(translated ? m.legal_privacy_link() : "Privacy Policy"),
    ".",
  );
};
