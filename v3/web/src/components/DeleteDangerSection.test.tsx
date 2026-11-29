import { afterEach, expect, test } from "bun:test";
import { act } from "react";
import { createAgent } from "@ui-sdk/react/agent";
import { type Mounted, mountComponent, setupDom } from "@/test/dom.ts";
import { DeleteDangerSection } from "./DeleteDangerSection.tsx";

setupDom();

let approve = false;
const agent = createAgent({ allow: (step) => !step.confirm || approve });
let mounted: Mounted | null = null;

afterEach(async () => {
  approve = false;

  if (mounted) {
    await mounted.unmount();
    mounted = null;
  }
});

test("DeleteDangerSection trigger opens confirm dialog without colliding with confirm label", async () => {
  let deleted = 0;

  mounted = await mountComponent(
    <DeleteDangerSection
      title="Delete event"
      description="Removes the event, its topics, and every participant."
      triggerLabel="Delete event"
      dialogTitle="Delete Summer Marathon?"
      dialogDescription="This cannot be undone."
      confirmLabel="Delete forever"
      failure="Couldn't delete the event."
      onConfirm={async () => {
        deleted += 1;
      }}
    />,
  );

  const visible = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== "more");

  for (const entry of visible) {
    expect(entry.label).toBeTruthy();
  }

  expect(visible.map((entry) => entry.label)).toContain("Delete event");

  let opened: Awaited<ReturnType<typeof agent.act>> | undefined;

  await act(async () => {
    opened = await agent.act({
      steps: [{ ref: "Delete event", action: "press" }],
    });
  });

  expect(opened?.ok).toBe(true);

  let refused: Awaited<ReturnType<typeof agent.act>> | undefined;

  await act(async () => {
    refused = await agent.act({
      steps: [{ ref: "Delete Summer Marathon?", action: "press", args: ["Delete forever"] }],
    });
  });

  expect(refused?.ok).toBe(false);
  expect(deleted).toBe(0);

  approve = true;

  let confirmed: Awaited<ReturnType<typeof agent.act>> | undefined;

  await act(async () => {
    confirmed = await agent.act({
      steps: [
        { ref: "Delete event", action: "press" },
        { ref: "Delete Summer Marathon?", action: "press", args: ["Delete forever"] },
      ],
    });
  });

  expect(confirmed?.ok).toBe(true);
  expect(deleted).toBe(1);
});
