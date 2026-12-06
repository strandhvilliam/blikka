import { afterEach, expect, mock, test } from "bun:test";
import { act, useState } from "react";
import { useSelector } from "@xstate/store-react";
import { createAgent } from "@ui-sdk/react/agent";
import type { LiveCompetition } from "@/api/live.ts";
import { type Mounted, mountComponent, setupDom } from "@/test/dom.ts";
import { type EntryAnswers, noAnswers } from "./entry.logic.ts";
import { createEntryStore } from "./entry.store.ts";

await mock.module("cloudflare:workers", () => ({
  env: { API_URL: "http://localhost", SENTRY_DSN: "", SENTRY_ENVIRONMENT: "test" },
}));

const { YouStep } = await import("./EntrySteps.tsx");

setupDom();

const agent = createAgent();
let mounted: Mounted | null = null;

afterEach(async () => {
  if (mounted) {
    await mounted.unmount();
    mounted = null;
  }

  window.sessionStorage.clear();
});

const competition: LiveCompetition = {
  id: "comp-1",
  slug: "stockholm",
  name: "Stockholm Fotomaraton",
  description: "",
  organization_name: "Fotomaraton",
  topic_count: 1,
  time_zone: "Europe/Stockholm",
  opens_at: null,
  closes_at: null,
  reference_prefix: null,
  reference_digits: null,
  reference_mode: "assigned",
  classes: [],
  divisions: [],
};

function Harness({ onDone, claim = false }: { onDone: () => void; claim?: boolean }) {
  const [store] = useState(() => createEntryStore("comp-1"));
  const context = useSelector(store, (snapshot) => snapshot.context);

  const answers: EntryAnswers = {
    ...noAnswers,
    claim,
    number: claim ? 42 : null,
    firstName: context.typedFirstName ?? "",
    lastName: context.typedLastName ?? "",
    email: context.typedEmail ?? "",
  };

  return (
    <YouStep
      competition={competition}
      store={store}
      answers={answers}
      steps={["you", "confirm"]}
      onDone={onDone}
      signedIn={false}
      onRecover={() => {}}
    />
  );
}

test("YouStep blocks invalid email typos with inline feedback and advances once fixed", async () => {
  let done = 0;

  mounted = await mountComponent(
    <Harness
      onDone={() => {
        done += 1;
      }}
    />,
  );

  const controls = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== "more");

  for (const control of controls) {
    expect(control.label).toBeTruthy();
  }

  let result: Awaited<ReturnType<typeof agent.act>> | undefined;

  await act(async () => {
    result = await agent.act({
      steps: [
        { ref: "First name", action: "setValue", args: ["Anna"] },
        { ref: "Last name", action: "setValue", args: ["Berg"] },
        { ref: "Email", action: "setValue", args: ["anna@gmail,com"] },
      ],
    });
  });

  expect(result?.ok).toBe(true);

  await act(async () => {
    result = await agent.act({
      steps: [{ ref: "Continue", action: "press" }],
    });
  });

  expect(result?.ok).toBe(true);
  expect(done).toBe(0);
  expect(document.body.textContent).toContain("Enter a valid email address, like name@example.com.");
  expect(document.getElementById("entry-keyboard-hold")).toBeNull();

  const emailInput = document.querySelector<HTMLInputElement>('input[type="email"]');

  expect(emailInput?.getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(emailInput);

  await act(async () => {
    result = await agent.act({
      steps: [{ ref: "Email", action: "setValue", args: ["anna@gmail"] }],
    });
  });

  expect(result?.ok).toBe(true);

  await act(async () => {
    result = await agent.act({
      steps: [{ ref: "Continue", action: "press" }],
    });
  });

  expect(result?.ok).toBe(true);
  expect(done).toBe(0);
  expect(document.body.textContent).toContain("Enter a valid email address, like name@example.com.");

  await act(async () => {
    result = await agent.act({
      steps: [{ ref: "Email", action: "setValue", args: ["anna@gmail.com"] }],
    });
  });

  expect(result?.ok).toBe(true);
  expect(document.body.textContent).not.toContain("Enter a valid email address");

  await act(async () => {
    result = await agent.act({
      steps: [{ ref: "Continue", action: "press" }],
    });
  });

  expect(result?.ok).toBe(true);
  expect(done).toBe(1);
});

test("YouStep claim flow blocks an invalid email and focuses empty email without format error", async () => {
  let done = 0;

  mounted = await mountComponent(
    <Harness
      claim
      onDone={() => {
        done += 1;
      }}
    />,
  );

  await act(async () => {
    await agent.act({
      steps: [{ ref: "Continue", action: "press" }],
    });
  });

  const emailInput = document.querySelector<HTMLInputElement>('input[type="email"]');

  expect(done).toBe(0);
  expect(document.activeElement).toBe(emailInput);
  expect(document.body.textContent).not.toContain("Enter a valid email address");

  await act(async () => {
    await agent.act({
      steps: [{ ref: "Email", action: "setValue", args: ["anna@gmail,com"] }],
    });
  });

  await act(async () => {
    await agent.act({
      steps: [{ ref: "Continue", action: "press" }],
    });
  });

  expect(done).toBe(0);
  expect(document.body.textContent).toContain("Enter a valid email address, like name@example.com.");
});
