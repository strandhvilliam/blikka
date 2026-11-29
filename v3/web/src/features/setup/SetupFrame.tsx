import { IconArrowLeft, IconX } from "@tabler/icons-react";
import { type ComponentProps, type ReactNode, useId, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Progress } from "@ui-sdk/react/progress";
import { FormError } from "@/components/FormError.tsx";
import { position } from "@/lib/format.ts";

export type SetupFrameProps = {
  question: string;
  hint: ReactNode;
  progress: [step: number, of: number];
  exit: { label: string; link: ComponentProps<typeof Button>["render"] };
  preview: ReactNode;
  direction?: "forward" | "back";
  back?: () => void;
  skip?: () => void;
  action?: string;
  complete: boolean;
  submit: () => Promise<string | void> | string | void;
  children: (labelId: string) => ReactNode;
};

export function SetupFrame({
  question,
  hint,
  progress: [step, of],
  exit,
  preview,
  direction = "forward",
  back,
  skip,
  action = "Continue",
  complete,
  submit,
  children,
}: SetupFrameProps) {
  const id = useId();
  const [error, setError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  return (
    <form
      data-slot="setup"
      data-direction={direction}
      onSubmit={async (e) => {
        e.preventDefault();
        setSubmitting(true);
        setError(undefined);

        try {
          const message = await submit();

          if (message) {
            setError(message);
          }
        } catch {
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
          className="ms-auto flex! w-auto! min-w-0! items-center gap-3"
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
          <span aria-hidden className="font-mono text-xs tabular-nums">
            {position(step)}
            <span className="text-muted-foreground">/{position(of)}</span>
          </span>
        </Progress>
      </header>

      <div data-slot="setup-content">
        <div className="flex flex-col gap-2">
          <h1 id={id} className="text-3xl font-semibold tracking-[-0.03em] text-balance lg:text-4xl">
            {question}
          </h1>
          <p className="text-base text-pretty text-muted-foreground">{hint}</p>
        </div>
        {children(id)}
        <FormError>{error}</FormError>
      </div>

      <aside aria-label="Preview" data-slot="setup-preview">
        {preview}
      </aside>

      <footer data-slot="setup-footer">
        {back && (
          <Button disabled={submitting} onClick={back}>
            <IconArrowLeft aria-hidden />
            Back
          </Button>
        )}
        <div className="ms-auto flex gap-2">
          {skip && (
            <Button className="border-transparent" disabled={submitting} onClick={skip}>
              Skip
            </Button>
          )}
          <Button type="submit" data-variant="solid" disabled={submitting || !complete}>
            {action}
          </Button>
        </div>
      </footer>
    </form>
  );
}
