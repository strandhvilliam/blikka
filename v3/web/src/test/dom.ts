import { Window } from "happy-dom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

declare global {
  var __UI_SDK_STRICT__: boolean | undefined;
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

let installed = false;

export function setupDom() {
  if (installed) {
    return;
  }

  installed = true;
  const dom = new Window({ url: "http://localhost:3000/" });

  Object.assign(globalThis, {
    window: dom,
    document: dom.document,
    navigator: dom.navigator,
    location: dom.location,
    Document: dom.Document,
    ShadowRoot: dom.ShadowRoot,
    HTMLElement: dom.HTMLElement,
    Element: dom.Element,
    Node: dom.Node,
    NodeFilter: dom.NodeFilter,
    Text: dom.Text,
    DocumentFragment: dom.DocumentFragment,
    HTMLInputElement: dom.HTMLInputElement,
    HTMLTextAreaElement: dom.HTMLTextAreaElement,
    HTMLSelectElement: dom.HTMLSelectElement,
    HTMLOptionElement: dom.HTMLOptionElement,
    HTMLButtonElement: dom.HTMLButtonElement,
    HTMLFormElement: dom.HTMLFormElement,
    HTMLFieldSetElement: dom.HTMLFieldSetElement,
    HTMLDialogElement: dom.HTMLDialogElement,
    HTMLLabelElement: dom.HTMLLabelElement,
    HTMLAnchorElement: dom.HTMLAnchorElement,
    HTMLDivElement: dom.HTMLDivElement,
    HTMLSpanElement: dom.HTMLSpanElement,
    HTMLImageElement: dom.HTMLImageElement,
    HTMLStyleElement: dom.HTMLStyleElement,
    SVGElement: dom.SVGElement,
    Range: dom.Range,
    Event: dom.Event,
    CustomEvent: dom.CustomEvent,
    MouseEvent: dom.MouseEvent,
    PointerEvent: dom.PointerEvent,
    KeyboardEvent: dom.KeyboardEvent,
    FocusEvent: dom.FocusEvent,
    InputEvent: dom.InputEvent,
    MutationObserver: dom.MutationObserver,
    ResizeObserver: dom.ResizeObserver,
    DOMParser: dom.DOMParser,
    getComputedStyle: dom.getComputedStyle.bind(dom),
    scrollTo: dom.scrollTo.bind(dom),
    requestAnimationFrame: (callback: FrameRequestCallback) => setTimeout(() => callback(Date.now()), 0),
    cancelAnimationFrame: (id: number) => clearTimeout(id),
    IS_REACT_ACT_ENVIRONMENT: true,
    __UI_SDK_STRICT__: true,
  });

  // Polyfill browser APIs that ui-sdk primitives call when opening popups and measuring focus.
  Object.assign(dom.HTMLElement.prototype, {
    showPopover(this: HTMLElement) {
      this.setAttribute("data-popover-open", "");
    },
    hidePopover(this: HTMLElement) {
      this.removeAttribute("data-popover-open");
    },
  });

  dom.Element.prototype.getAnimations = () => [];
  dom.Element.prototype.scrollIntoView = function scrollIntoView() {};

  dom.Element.prototype.checkVisibility = () => true;
  Object.assign(dom.document, { elementFromPoint: () => null, elementsFromPoint: () => [] });

  const style = dom.document.createElement("style");
  style.textContent = "[popover] { display: block !important }";
  dom.document.head.append(style);
}

export type Mounted = {
  container: HTMLElement;
  rerender: (next: ReactNode) => Promise<void>;
  unmount: () => Promise<void>;
};

export async function mountComponent(ui: ReactNode): Promise<Mounted> {
  setupDom();
  const container = document.createElement("div");
  document.body.appendChild(container);
  let root: Root | null = null;

  await act(async () => {
    root = createRoot(container);
    root.render(ui);
  });

  return {
    container,
    rerender: async (next: ReactNode) => {
      await act(async () => {
        root?.render(next);
      });
    },
    unmount: async () => {
      await act(async () => {
        root?.unmount();
      });
      container.remove();
    },
  };
}
