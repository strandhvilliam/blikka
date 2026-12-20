import type * as Html from "effect/ui/html/Html";
import { ToasterRelay, ToastProvider } from "effect/ui/kit";
import { IconCircleCheckFilled, IconCircleX, IconInfoCircle, IconX } from "@/components/icons.ts";
import type { UiChild } from "./types.ts";

const toastIcon = <M>(h: Html.H<M>, type: string | undefined) => {
  switch (type) {
    case "success":
      return h.span
        .attr("data-slot", "toast-icon")
        .attr("data-type", "success")
        .attr("aria-hidden", "true")
        .children(IconCircleCheckFilled(h, { size: 17 }));
    case "error":
      return h.span
        .attr("data-slot", "toast-icon")
        .attr("data-type", "error")
        .attr("aria-hidden", "true")
        .children(IconCircleX(h, { size: 17, stroke: 2 }));
    case "info":
      return h.span
        .attr("data-slot", "toast-icon")
        .attr("data-type", "info")
        .attr("aria-hidden", "true")
        .children(IconInfoCircle(h, { size: 17, stroke: 1.9 }));
    case "loading":
      return h.span
        .attr("data-slot", "toast-icon")
        .attr("data-type", "loading")
        .attr("aria-hidden", "true")
        .children(h.span.attr("data-slot", "toast-spinner"));
    default:
      return null;
  }
};

export const AppToastProvider = <M, R>(h: Html.H<M>, content: UiChild<M, R>) =>
  ToastProvider(h, {
    props: {
      limit: 3,
      timeout: 4200,
      swipeDirections: ["down", "right"],
      swipeDistance: 40,
      swipeVelocity: 0.35,
    },
    view: (toastProvider) =>
      h.div.style({ display: "contents" }).children(
        content,
        ToasterRelay(h, {}),
        toastProvider.viewport(h.div.attr("data-slot", "toast-viewport")).children(
          toastProvider.toasts.map((toast) =>
            toastProvider
              .root({
                element: h.div.attr("data-slot", "toast"),
                toast,
              })
              .children(
                toastProvider
                  .content({
                    element: h.div.attr("data-slot", "toast-content"),
                    toast,
                  })
                  .children(
                    toastIcon(h, toast.type),
                    h.div
                      .attr("data-slot", "toast-body")
                      .children(
                        toast.title !== undefined &&
                          toastProvider
                            .title({ element: h.div.attr("data-slot", "toast-title"), toast })
                            .children(toast.title),
                        toast.description !== undefined &&
                          toastProvider
                            .description({ element: h.div.attr("data-slot", "toast-description"), toast })
                            .children(toast.description),
                      ),
                    toastProvider
                      .close({
                        element: h.button.attr("data-slot", "toast-close").attr("aria-label", "Dismiss"),
                        toast,
                      })
                      .children(IconX(h, { size: 14, stroke: 2 })),
                  ),
              ),
          ),
        ),
      ),
  });
