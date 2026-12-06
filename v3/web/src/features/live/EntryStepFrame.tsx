import { useSelector } from "@xstate/store-react";
import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "@ui-sdk/react/button";
import type { ErrorTag } from "@/api/client.ts";
import type { LiveCompetition } from "@/api/live.ts";
import { FormError } from "@/components/FormError.tsx";
import { m } from "@/paraglide/messages.js";
import { type EntryAnswers, type EntryStep, refusalStep } from "./entry.logic.ts";
import type { EntryStore } from "./entry.store.ts";
import { holdKeyboard } from "./keyboard.ts";

export type StepProps = {
  competition: LiveCompetition;
  store: EntryStore;
  answers: EntryAnswers;
  steps: EntryStep[];
  onDone: () => void;
};

export const refusalText = (refused: ErrorTag | "failed") => {
  const texts: Partial<Record<ErrorTag | "failed", string>> = {
    RegistrationClosed: m.live_entry_refused_closed(),
    AlreadyRegistered: m.live_entry_refused_email_taken(),
    RegistrationMismatch: m.live_entry_refused_mismatch(),
    ReferenceTaken: m.live_entry_refused_number_taken(),
    ClassRequired: m.live_entry_refused_class_required(),
    ClassNotFound: m.live_entry_refused_class_gone(),
    DivisionRequired: m.live_entry_refused_division_required(),
    DivisionNotFound: m.live_entry_refused_division_gone(),
  };

  return texts[refused];
};

export const useRefusal = (store: EntryStore, steps: EntryStep[], step: EntryStep) => {
  const refused = useSelector(store, (snapshot) => snapshot.context.refused);

  if (!refused || refusalStep(refused === "failed" ? undefined : refused, steps) !== step) {
    return null;
  }

  return refused;
};

export const nudge = (element: HTMLElement | null) => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }

  element?.animate(
    { transform: ["translateX(0)", "translateX(-3px)", "translateX(3px)", "translateX(-2px)", "translateX(0)"] },
    { duration: 280, easing: "ease-out" },
  );
};

export function StepScreen({
  titleId,
  title,
  description,
  children,
  error,
  action,
}: {
  titleId?: string;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  error?: ReactNode;
  action: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!heading.current?.closest("form")?.contains(document.activeElement)) {
      heading.current?.focus({ preventScroll: true });
    }
  }, []);

  return (
    <form noValidate className="flex flex-1 flex-col" onSubmit={(e) => e.preventDefault()}>
      <div className="flex flex-col gap-2 text-center">
        <h1
          ref={heading}
          id={titleId}
          tabIndex={-1}
          className="text-[1.75rem] leading-[1.15] font-semibold tracking-tight text-balance outline-none wrap-anywhere"
        >
          {title}
        </h1>
        {description && <p className="text-pretty text-muted-foreground">{description}</p>}
      </div>
      <div className="mt-6 flex flex-col gap-4">{children}</div>
      <div className="sticky bottom-0 -mx-4 mt-auto flex flex-col gap-3 bg-muted px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] before:pointer-events-none before:absolute before:inset-x-0 before:-top-6 before:h-6 before:bg-linear-to-t before:from-muted sm:-mx-5 sm:px-5 sm:pb-8">
        <FormError>{error}</FormError>
        {action}
      </div>
    </form>
  );
}

export const group = "flex flex-col divide-y divide-border overflow-hidden rounded-xl bg-card";

export const cellField =
  "[&_[data-slot=input]]:border-transparent [&_[data-slot=input]]:bg-card [&_[data-slot=input]]:outline-none";

export const rowLabel = "w-24 shrink-0 text-base font-normal";

export const rowInput =
  "h-12 min-w-0 flex-1 border-0 bg-transparent px-0 text-base shadow-none focus-visible:outline-none";

export function ContinueButton({
  disabled,
  onBlocked,
  onClick,
}: {
  disabled?: boolean;
  onBlocked?: () => void;
  onClick: () => void | Promise<void>;
}) {
  const go = (e: React.MouseEvent<HTMLElement>) => {
    const form = e.currentTarget.closest("form");

    if (disabled) {
      if (onBlocked) {
        onBlocked();

        return;
      }

      const choices = form?.querySelector<HTMLElement>("[role=radiogroup]");
      const missing = form?.querySelector<HTMLElement>("input:invalid");

      if (choices) {
        nudge(choices);
      } else {
        missing?.focus();
        nudge(missing?.closest<HTMLElement>("[data-entry-cell]") ?? null);
      }

      return;
    }

    if (document.activeElement instanceof HTMLInputElement) {
      holdKeyboard();
    }

    return onClick();
  };

  return (
    <Button type="submit" data-variant="solid" className="h-12 text-base" onClick={go}>
      {m.live_continue()}
    </Button>
  );
}
