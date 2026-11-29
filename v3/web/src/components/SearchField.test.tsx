import { afterEach, expect, test } from "bun:test";
import { act, useState } from "react";
import { createAgent } from "@ui-sdk/react/agent";
import { type Mounted, mountComponent, setupDom } from "@/test/dom.ts";
import { SearchField } from "./SearchField.tsx";

setupDom();

const agent = createAgent();
let mounted: Mounted | null = null;

afterEach(async () => {
  if (mounted) {
    await mounted.unmount();
    mounted = null;
  }
});

test("SearchField exposes its named search input and updates on agent setValue", async () => {
  const changes: Array<string> = [];

  function Harness() {
    const [query, setQuery] = useState("");

    return (
      <SearchField
        label="Search participants"
        value={query}
        onChange={(next) => {
          setQuery(next);
          changes.push(next);
        }}
        shortcut="/"
      />
    );
  }

  mounted = await mountComponent(<Harness />);

  const entries = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== "more");

  for (const entry of entries) {
    expect(entry.label).toBeTruthy();
  }

  expect(entries.map((entry) => entry.label)).toContain("Search participants");

  let result: Awaited<ReturnType<typeof agent.act>> | undefined;

  await act(async () => {
    result = await agent.act({
      steps: [{ ref: "Search participants", action: "setValue", args: ["Astrid"] }],
    });
  });

  expect(result?.ok).toBe(true);
  expect(changes).toEqual(["Astrid"]);
  expect(mounted.container.querySelector("input")?.value).toBe("Astrid");
});
