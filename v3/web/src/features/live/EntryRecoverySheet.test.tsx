import { afterEach, expect, test } from "bun:test";
import { act } from "react";
import { createAgent } from "@ui-sdk/react/agent";
import { type Mounted, mountComponent, setupDom } from "@/test/dom.ts";
import { EntryRecoverySheet, type EntryRecoverySignIn } from "./EntryRecoverySheet.tsx";
import { refusalText } from "./EntryStepFrame.tsx";

setupDom();

const agent = createAgent();
let mounted: Mounted | null = null;

afterEach(async () => {
  if (mounted) {
    await mounted.unmount();
    mounted = null;
  }
});

const makeSignIn = (overrides: Partial<EntryRecoverySignIn> = {}): EntryRecoverySignIn => ({
  email: "",
  setEmail: () => {},
  otp: "",
  setOtp: () => {},
  otpSent: false,
  error: undefined,
  submitting: false,
  sendOtp: async () => {},
  verifyOtp: async () => {},
  changeEmail: () => {},
  reset: () => {},
  ...overrides,
});

test("EntryRecoverySheet sends an email code and lets the user verify or switch email", async () => {
  let sent = 0;
  const verified: Array<string> = [];
  let changed = 0;

  const emailSignIn = makeSignIn({
    email: "ada@outlook.com",
    sendOtp: async () => {
      sent += 1;
    },
  });

  mounted = await mountComponent(<EntryRecoverySheet open onOpenChange={() => {}} signIn={emailSignIn} />);

  const controls = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== "more");

  for (const control of controls) {
    expect(control.label).toBeTruthy();
  }

  let sendResult: Awaited<ReturnType<typeof agent.act>> | undefined;

  await act(async () => {
    sendResult = await agent.act({
      steps: [{ ref: "Email me a code", action: "press" }],
    });
  });

  expect(sendResult?.ok).toBe(true);
  expect(sent).toBe(1);

  const otpSignIn = makeSignIn({
    email: "ada@outlook.com",
    otp: "123456",
    otpSent: true,
    verifyOtp: async (code) => {
      verified.push(code);
    },
    changeEmail: () => {
      changed += 1;
    },
  });

  await mounted.rerender(<EntryRecoverySheet open onOpenChange={() => {}} signIn={otpSignIn} />);

  expect(document.body.textContent).toContain("ada@outlook.com");

  let verifyResult: Awaited<ReturnType<typeof agent.act>> | undefined;

  await act(async () => {
    verifyResult = await agent.act({
      steps: [
        { ref: "Sign in", action: "press" },
        { ref: "Use a different email", action: "press" },
      ],
    });
  });

  expect(verifyResult?.ok).toBe(true);
  expect(verified).toEqual(["123456"]);
  expect(changed).toBe(1);
});

test("EntryRecoverySheet shows localized send and verify errors", async () => {
  mounted = await mountComponent(
    <EntryRecoverySheet
      open
      onOpenChange={() => {}}
      signIn={makeSignIn({ email: "ada@icloud.com", error: { step: "send", message: "rate limited" } })}
    />,
  );

  expect(document.body.textContent).toContain("Couldn't send a code.");

  await mounted.rerender(
    <EntryRecoverySheet
      open
      onOpenChange={() => {}}
      signIn={makeSignIn({
        email: "ada@icloud.com",
        otpSent: true,
        error: { step: "verify", message: "invalid" },
      })}
    />,
  );

  expect(document.body.textContent).toContain("That code didn't work.");
});

test("AlreadyRegistered refusal copy does not direct guests to Google", () => {
  const message = refusalText("AlreadyRegistered");

  expect(message).toBe("That email is already registered for this event.");
  expect(message).not.toContain("Google");
});
