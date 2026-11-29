// iOS opens the keyboard only for a focus inside a tap. A step's field mounts after the tap that led to it, so the tap
// focuses this hidden stand-in, which keeps the keyboard up until the field's autoFocus takes over. Moving the
// keyboard down and up again between two typed steps was also what made the page jump.
const ID = "entry-keyboard-hold";

export function holdKeyboard() {
  let proxy = document.getElementById(ID);

  if (!proxy) {
    proxy = document.createElement("input");
    proxy.id = ID;
    proxy.setAttribute("aria-hidden", "true");
    proxy.tabIndex = -1;
    // 16px, so iOS doesn't zoom in on it.
    proxy.style.cssText =
      "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;border:0;padding:0";
    document.body.appendChild(proxy);
  }

  proxy.focus({ preventScroll: true });
}

// Called once a step has mounted: if no field took focus over, the keyboard goes down with the stand-in.
export function releaseKeyboard() {
  const proxy = document.getElementById(ID);

  if (!proxy) {
    return;
  }

  if (document.activeElement === proxy) {
    proxy.blur();
  }

  proxy.remove();
}
