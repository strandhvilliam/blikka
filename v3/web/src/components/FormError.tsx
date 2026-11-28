import type { ReactNode } from "react";

// What went wrong with what was just submitted. Renders nothing without a message.
export function FormError({ children, className = "" }: { children: ReactNode; className?: string }) {
  return children ? (
    <p role="alert" className={`text-sm text-destructive ${className}`}>
      {children}
    </p>
  ) : null;
}
