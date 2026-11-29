import { afterEach, expect, test } from "bun:test";
import { act, useState } from "react";
import { createAgent } from "@ui-sdk/react/agent";
import { ApiError } from "@/api/errors.ts";
import { type Mounted, mountComponent, setupDom } from "@/test/dom.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";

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

test("ConfirmDialog requires approval for its confirm action and runs onConfirm when approved", async () => {
  let confirmed = 0;

  function Harness() {
    const [open, setOpen] = useState(true);

    return (
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Delete topic?"
        description="Removes the topic and its photos."
        action="Delete forever"
        failure="Couldn't delete the topic."
        onConfirm={async () => {
          confirmed += 1;
        }}
      />
    );
  }

  mounted = await mountComponent(<Harness />);

  const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== "more");

  for (const entry of entries) {
    expect(entry.label).toBeTruthy();
  }

  let refused: Awaited<ReturnType<typeof agent.act>> | undefined;

  await act(async () => {
    refused = await agent.act({
      steps: [{ ref: "Delete topic?", action: "press", args: ["Delete forever"] }],
    });
  });

  expect(refused?.ok).toBe(false);
  expect(confirmed).toBe(0);

  await mounted.unmount();
  mounted = await mountComponent(<Harness />);
  approve = true;

  let allowed: Awaited<ReturnType<typeof agent.act>> | undefined;

  await act(async () => {
    allowed = await agent.act({
      steps: [{ ref: "Delete topic?", action: "press", args: ["Delete forever"] }],
    });
  });

  expect(allowed?.ok).toBe(true);
  expect(confirmed).toBe(1);
});

test("ConfirmDialog displays a tag-specific failure message when onConfirm rejects with ApiError", async () => {
  function Harness() {
    const [open, setOpen] = useState(true);

    return (
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Remove class?"
        description="Removes this class from the event."
        action="Remove forever"
        failure="Couldn't remove the class."
        failureMessages={{ ClassHasParticipants: "Move participants out of this class first." }}
        onConfirm={async () => {
          throw new ApiError(new Response(null, { status: 409 }), { _tag: "ClassHasParticipants" });
        }}
      />
    );
  }

  mounted = await mountComponent(<Harness />);
  approve = true;

  await act(async () => {
    await agent.act({
      steps: [{ ref: "Remove class?", action: "press", args: ["Remove forever"] }],
    });
  });

  expect(document.body.textContent).toContain("Move participants out of this class first.");
});
