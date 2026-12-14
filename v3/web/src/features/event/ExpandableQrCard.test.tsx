import { afterEach, expect, test } from "bun:test";
import { act } from "react";
import { createAgent } from "@ui-sdk/react/agent";
import { type Mounted, mountComponent, setupDom } from "@/test/dom.ts";
import { ExpandableQrCard } from "./ExpandableQrCard.tsx";

setupDom();

const agent = createAgent();
let mounted: Mounted | null = null;

afterEach(async () => {
  if (mounted) {
    await mounted.unmount();
    mounted = null;
  }
});

test("ExpandableQrCard opens and closes the fullscreen QR dialog with labeled controls", async () => {
  mounted = await mountComponent(
    <ExpandableQrCard
      eventName="Golden Hour"
      subtitle="Scan to upload your shot."
      path="/e/golden-hour"
      label="Join & upload"
      statusBadge="41 of 54 uploaded"
    />,
  );

  const initialEntries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== "more");

  for (const entry of initialEntries) {
    expect(entry.label).toBeTruthy();
  }

  const expandButton = document.querySelector('button[aria-label="Expand QR code"]');
  expect(expandButton).not.toBeNull();

  await act(async () => {
    expandButton?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });

  expect(document.body.textContent).toContain("Golden Hour");
  expect(document.body.textContent).toContain("41 of 54 uploaded");

  const closeResult = await act(async () =>
    agent.act({
      steps: [{ ref: "Golden Hour", action: "press", args: ["Done"] }],
    }),
  );

  expect(closeResult.ok).toBe(true);
});
