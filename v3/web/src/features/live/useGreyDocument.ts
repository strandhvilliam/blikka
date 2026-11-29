import { useEffect } from "react";

// Safari paints the strips around the page (under the status bar, behind its own bar over the keyboard) in the
// document's colour, so a page on the grey muted tone gives the whole document that grey while it's open.
export function useGreyDocument() {
  useEffect(() => {
    const root = document.documentElement;

    root.style.backgroundColor = "var(--ui-muted)";
    document.body.style.backgroundColor = "var(--ui-muted)";

    return () => {
      root.style.backgroundColor = "";
      document.body.style.backgroundColor = "";
    };
  }, []);
}
