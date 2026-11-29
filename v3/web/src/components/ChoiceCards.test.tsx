import { afterEach, expect, test } from "bun:test";
import { act, useState } from "react";
import { createAgent } from "@ui-sdk/react/agent";
import { type Mounted, mountComponent, setupDom } from "@/test/dom.ts";
import { ChoiceCards } from "./ChoiceCards.tsx";

setupDom();

const agent = createAgent();
let mounted: Mounted | null = null;

afterEach(async () => {
  if (mounted) {
    await mounted.unmount();
    mounted = null;
  }
});

test("ChoiceCards exposes named radio choices and lets an agent pick one", async () => {
  const picked: Array<string> = [];

  function Harness() {
    const [value, setValue] = useState<"all" | "sequence">("all");

    return (
      <div>
        <h2 id="order-heading">Topic order</h2>
        <ChoiceCards
          labelledBy="order-heading"
          value={value}
          onChange={(next) => {
            setValue(next);
            picked.push(next);
          }}
          options={[
            { value: "all", label: "All at once", description: "Every topic opens together." },
            { value: "sequence", label: "One after another", description: "Next unlocks when done." },
          ]}
        />
      </div>
    );
  }

  mounted = await mountComponent(<Harness />);

  const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== "more");

  for (const entry of entries) {
    expect(entry.label).toBeTruthy();
  }

  expect(entries.map((entry) => entry.label)).toContain("Topic order");

  let result: Awaited<ReturnType<typeof agent.act>> | undefined;

  await act(async () => {
    result = await agent.act({
      steps: [{ ref: "Topic order", action: "setValue", args: ["One after another"] }],
    });
  });

  expect(result?.ok).toBe(true);
  expect(picked).toEqual(["sequence"]);
});
