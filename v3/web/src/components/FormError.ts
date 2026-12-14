import type * as Html from "effect/ui/html/Html";

export const FormError = <M>(h: Html.H<M>, message: string | false | null | undefined, className = "") =>
  message ? h.p.attr("role", "alert").class(`text-sm text-destructive ${className}`).children(message) : null;
