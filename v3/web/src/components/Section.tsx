import type { ReactNode } from "react";
import { Button } from "@ui-sdk/react/button";
import { Card } from "./Card.tsx";
import { FormError } from "./FormError.tsx";

function Saved() {
  return (
    <p role="status" className="me-auto flex items-center gap-2 text-sm">
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-leaf" />
      Saved
    </p>
  );
}

type SectionProps = {
  title: ReactNode;
  description?: ReactNode;
  aside?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  tone?: "danger";
};

export function Section({ title, description, aside, footer, children, tone }: SectionProps) {
  return (
    <Card className={`overflow-hidden ${tone === "danger" ? "border-destructive/30" : ""}`}>
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3 px-5 pt-4 pb-4">
        <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-0.5">
          <h2 className="text-base font-semibold">{title}</h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {aside && <div className="flex shrink-0 items-center gap-2">{aside}</div>}
      </div>
      {children && <div className="flex flex-col gap-4 px-5 pb-5">{children}</div>}
      {footer && (
        <div
          className={`flex min-h-12 flex-wrap items-center justify-end gap-3 border-t px-5 py-2.5 ${tone === "danger" ? "border-destructive/20 bg-destructive/5" : "border-border bg-page"}`}
        >
          {footer}
        </div>
      )}
    </Card>
  );
}

// A section that saves a few settings together. Its footer says what happened to the last save (Saved, or what
// went wrong), a hint otherwise, and holds the Save button for those who may change it.
export function SettingsForm({
  canWrite,
  saved,
  error,
  hint,
  disabled,
  onSubmit,
  onChange,
  ...section
}: Omit<SectionProps, "footer" | "tone"> & {
  canWrite: boolean;
  // The last save went through and nothing has changed since.
  saved: boolean;
  error?: string | false | null;
  hint?: ReactNode;
  // Nothing to save, a save under way, or a field that isn't valid.
  disabled: boolean;
  onSubmit: () => void;
  onChange?: () => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      onChange={onChange}
    >
      <Section
        {...section}
        footer={
          (canWrite || hint) && (
            <>
              {saved ? (
                <Saved />
              ) : error ? (
                <FormError className="me-auto">{error}</FormError>
              ) : (
                hint && <p className="me-auto text-sm text-muted-foreground">{hint}</p>
              )}
              {canWrite && (
                <Button type="submit" data-variant="solid" disabled={disabled}>
                  Save
                </Button>
              )}
            </>
          )
        }
      />
    </form>
  );
}
