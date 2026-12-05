import { IconArrowLeft, IconCheck, IconX } from "@tabler/icons-react";
import { type ComponentProps, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Progress } from "@ui-sdk/react/progress";
import { FormError } from "@/components/FormError.tsx";
import { position } from "@/lib/format.ts";
import { SetupPhotoPanel } from "./SetupPhotoPanel.tsx";

export type SetupFrameProps = {
  question: string;
  hint: ReactNode;
  progress: [step: number, of: number];
  exit: { label: string; link: ComponentProps<typeof Button>["render"] };
  direction?: "forward" | "back";
  back?: () => void;
  skip?: () => void;
  action?: string;
  completion?: { title: string; subtitle?: string };
  complete: boolean;
  submit: () => Promise<string | void> | string | void;
  children: (labelId: string) => ReactNode;
};

type CurtainStart = {
  rect: { top: number; right: number; bottom: number; left: number } | null;
};

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function SetupFrame({
  question,
  hint,
  progress: [step, of],
  exit,
  direction = "forward",
  back,
  skip,
  action = "Continue",
  completion,
  complete,
  submit,
  children,
}: SetupFrameProps) {
  const id = useId();
  const [error, setError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  const [curtain, setCurtain] = useState<CurtainStart | null>(null);
  const previewRef = useRef<HTMLElement>(null);
  const curtainRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    },
    [],
  );

  useLayoutEffect(() => {
    const element = curtainRef.current;

    if (!curtain || !element) {
      return;
    }

    if (curtain.rect && !prefersReducedMotion()) {
      element.animate(
        [
          {
            top: `${curtain.rect.top}px`,
            right: `${curtain.rect.right}px`,
            bottom: `${curtain.rect.bottom}px`,
            left: `${curtain.rect.left}px`,
          },
          {
            top: "0.75rem",
            right: "0.75rem",
            bottom: "0.75rem",
            left: "0.75rem",
          },
        ],
        {
          duration: 520,
          easing: "cubic-bezier(0.32, 0.72, 0, 1)",
          fill: "forwards",
        },
      );
    } else {
      element.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 220,
        easing: "cubic-bezier(0.23, 1, 0.32, 1)",
        fill: "forwards",
      });
    }
  }, [curtain]);

  const measurePanelRect = (): CurtainStart["rect"] => {
    const rect = previewRef.current?.getBoundingClientRect();

    if (!rect || rect.width === 0 || rect.height === 0) {
      return null;
    }

    return {
      top: Math.max(0, rect.top),
      right: Math.max(0, window.innerWidth - rect.right),
      bottom: Math.max(0, window.innerHeight - rect.bottom),
      left: Math.max(0, rect.left),
    };
  };

  return (
    <form
      data-slot="setup"
      data-direction={direction}
      data-completing={curtain ? "" : undefined}
      onSubmit={async (e) => {
        e.preventDefault();

        if (submitting || curtain) {
          return;
        }

        setSubmitting(true);
        setError(undefined);

        if (completion) {
          setCurtain({ rect: measurePanelRect() });

          const holdMs = prefersReducedMotion() ? 700 : 1350;

          await new Promise<void>((resolve) => {
            timerRef.current = window.setTimeout(() => {
              timerRef.current = null;
              resolve();
            }, holdMs);
          });
        }

        try {
          const message = await submit();

          if (message) {
            setCurtain(null);
            setError(message);
          }
        } catch {
          setCurtain(null);
          setError("Something went wrong. Try again.");
        } finally {
          setSubmitting(false);
        }
      }}
    >
      <header data-slot="setup-header">
        <Button aria-label={exit.label} className="no-underline" render={exit.link}>
          <IconX aria-hidden />
        </Button>
        <Progress
          aria-label="Setup"
          value={step}
          max={of}
          format={(value) => `Step ${value} of ${of}`}
          className="ms-auto items-center gap-3"
        >
          <span aria-hidden data-slot="setup-ticks">
            {Array.from({ length: of }, (_, index) => (
              <span
                key={index}
                data-state={index + 1 < step ? "done" : index + 1 === step ? "current" : "next"}
                data-was-current={index + 1 === (direction === "back" ? step + 1 : step - 1) || undefined}
              />
            ))}
          </span>
          <span aria-hidden className="inline-flex font-mono text-xs tabular-nums">
            <span key={step} data-slot="setup-step-num">
              {position(step)}
            </span>
            <span className="text-muted-foreground">/{position(of)}</span>
          </span>
        </Progress>
      </header>

      <div data-slot="setup-content">
        <div data-slot="setup-heading" className="flex flex-col gap-2">
          <h1 id={id} className="text-3xl font-semibold tracking-[-0.03em] text-balance lg:text-4xl">
            {question}
          </h1>
          <p className="text-base text-pretty text-muted-foreground">{hint}</p>
        </div>
        <div data-slot="setup-body" className="flex flex-col gap-4">
          {children(id)}
        </div>
        <FormError>{error}</FormError>
      </div>

      <aside ref={previewRef} aria-label="Photography showcase" data-slot="setup-preview">
        <SetupPhotoPanel step={step} of={of} />
      </aside>

      <footer data-slot="setup-footer">
        {back && (
          <span data-slot="setup-back">
            <Button disabled={submitting} onClick={back}>
              <IconArrowLeft aria-hidden />
              Back
            </Button>
          </span>
        )}
        <div className="ms-auto flex gap-2">
          {skip && (
            <Button data-variant="ghost" disabled={submitting} onClick={skip}>
              Skip
            </Button>
          )}
          <Button type="submit" data-variant="solid" disabled={submitting || !complete}>
            {action}
          </Button>
        </div>
      </footer>

      {curtain && completion && (
        <>
          <div ref={curtainRef} aria-hidden data-slot="setup-curtain" />
          <div role="status" aria-live="polite" data-slot="setup-complete">
            <div className="flex flex-col items-center gap-4 text-center">
              <span
                aria-hidden
                data-slot="setup-complete-mark"
                className="grid size-9 place-items-center rounded-full bg-foreground text-background"
              >
                <IconCheck className="size-4.5" stroke={2.25} />
              </span>
              <div data-slot="setup-complete-copy" className="flex flex-col items-center gap-2">
                <p className="text-2xl font-semibold tracking-[-0.03em] lg:text-3xl">{completion.title}</p>
                {completion.subtitle && (
                  <>
                    <span aria-hidden className="h-px w-8 bg-foreground/20" />
                    <p className="font-mono text-xs text-muted-foreground">{completion.subtitle}</p>
                  </>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </form>
  );
}
