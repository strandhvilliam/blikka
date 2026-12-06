import { IconArrowRight } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { BreakableEmail } from "@/components/BreakableEmail.tsx";
import { m } from "@/paraglide/messages.js";

export function ClosedRegistration({
  slug,
  signedInEmail,
  onSignOut,
}: {
  slug: string;
  signedInEmail: string | null;
  onSignOut: () => void;
}) {
  return (
    <section className="grain-card flex flex-col gap-4 rounded-3xl p-5 [corner-shape:squircle]">
      {signedInEmail ? (
        <>
          <div className="flex items-center justify-between gap-3 border-b border-foreground/8 pb-3">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{m.live_signed_in_as()}</p>
              <p className="truncate text-sm font-medium text-foreground">
                <BreakableEmail email={signedInEmail} />
              </p>
            </div>
            <Button data-variant="outline" className="h-8 shrink-0 px-3 text-xs" onClick={onSignOut}>
              {m.live_switch_account()}
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">{m.portal_not_in_event()}</p>
          <Button
            data-variant="raised"
            className="group h-12 w-full gap-2 text-base no-underline"
            render={<Link to="/portal" />}
          >
            {m.portal_title()}
            <IconArrowRight
              aria-hidden
              size={18}
              className="transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5"
            />
          </Button>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <h2 className="text-sm font-semibold text-foreground">{m.live_closed_already_entered()}</h2>
            <p className="text-sm text-muted-foreground">{m.portal_event_sign_in_body()}</p>
          </div>
          <Button
            data-variant="raised"
            className="group h-12 w-full gap-2 text-base no-underline"
            render={<Link to="/portal/$slug" params={{ slug }} />}
          >
            {m.live_portal_access()}
            <IconArrowRight
              aria-hidden
              size={18}
              className="transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5"
            />
          </Button>
        </>
      )}
    </section>
  );
}
