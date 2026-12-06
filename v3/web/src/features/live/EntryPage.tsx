import { IconChevronLeft } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { Navigate, getRouteApi, useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import { clearStorage } from "@xstate/store/persist";
import { useSelector } from "@xstate/store-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Progress } from "@ui-sdk/react/progress";
import { isTryingAsGuest } from "@/api/caller.ts";
import type { ErrorTag } from "@/api/client.ts";
import { myParticipantQuery } from "@/api/live.ts";
import { sessionQuery } from "@/api/session.ts";
import { useEmailCodeSignIn } from "@/components/useEmailCodeSignIn.ts";
import { parseReference } from "@/lib/reference.ts";
import { useBrowserValue } from "@/lib/useBrowserValue.ts";
import { useRememberedGuest } from "./useRememberedGuest.ts";
import {
  ENTRY_STEPS,
  type EntryAnswers,
  type EntryStep,
  entrySteps,
  refusalStep,
  stepAfter,
  stepBefore,
  stepToShow,
} from "./entry.logic.ts";
import { m } from "@/paraglide/messages.js";
import { createEntryStore } from "./entry.store.ts";
import { splitName } from "@/lib/names.ts";
import { releaseKeyboard } from "./keyboard.ts";
import { EntryRecoverySheet } from "./EntryRecoverySheet.tsx";
import { ChoiceStep, ConfirmStep, ListNumberStep, NumberStep, YouStep } from "./EntrySteps.tsx";

const route = getRouteApi("/e/$slug/join/$step");

export function EntryPage() {
  const competition = route.useLoaderData();
  const { slug, step: asked } = route.useParams();
  const { number: fromCard } = route.useSearch();
  const { session: signedIn } = route.useRouteContext();
  const session = isTryingAsGuest(competition.id) ? null : signedIn;
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const canGoBack = useCanGoBack();
  // The answers are in this tab's storage, which the server can't read, so the steps are worked out in the browser.
  const ready = useBrowserValue(() => true, false);
  const [store] = useState(() => createEntryStore(competition.id));
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const context = useSelector(store, (snapshot) => snapshot.context);
  const remembered = useRememberedGuest();

  const signIn = useEmailCodeSignIn({
    onSignedIn: async () => {
      await queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey });
      await queryClient.query(sessionQuery);
      await queryClient.invalidateQueries({ queryKey: myParticipantQuery(competition.id).queryKey });
      const participant = await queryClient.query(myParticipantQuery(competition.id));

      setRecoveryOpen(false);
      store.trigger.refusalCleared();

      if (participant) {
        void clearStorage(store);
      }

      await router.invalidate();
    },
  });

  const event = {
    typed: competition.reference_mode === "typed",
    guest: !session,
    nameless: !!session && !session.name,
    hasClasses: competition.classes.length > 0,
    hasDivisions: competition.divisions.length > 0,
  };

  const legacy = (from: typeof context) => (from.typedName === undefined ? undefined : splitName(from.typedName));

  const answersOf = (from: typeof context): EntryAnswers => ({
    number: from.number,
    claim: from.claim,
    firstName: from.typedFirstName ?? legacy(from)?.first_name ?? remembered.first_name,
    lastName: from.typedLastName ?? legacy(from)?.last_name ?? remembered.last_name,
    // Signed in, the email is the account's, so asking for a missing name answers the you step.
    email: session?.email ?? from.typedEmail ?? remembered.email,
    listNumber: parseReference(competition.reference_prefix, from.listNumber),
    classId: from.classId,
    divisionId: from.divisionId,
    asked: from.asked,
  });

  const answers = answersOf(context);
  const steps = entrySteps(event, answers);
  const step = stepToShow(asked, steps, answers);

  const goTo = (next: EntryStep) => void navigate({ to: "/e/$slug/join/$step", params: { slug, step: next } });

  // Worked out from the store as it is now, since an answer can change which steps follow.
  const stepsNow = () => {
    const now = answersOf(store.getSnapshot().context);

    return { now, steps: entrySteps(event, now) };
  };

  const advance = () => {
    const { now, steps: after } = stepsNow();

    goTo(stepAfter(step, after, now));
  };

  // The refusal is shown on the step that caused it, which may be one it just added.
  const refuse = (tag: ErrorTag | undefined) => {
    store.trigger.refused({ tag });
    goTo(refusalStep(tag, stepsNow().steps));
  };

  const back = () => {
    if (canGoBack) {
      router.history.back();

      return;
    }

    const before = stepBefore(step, steps);

    if (before) {
      goTo(before);
    } else {
      void navigate({ to: "/e/$slug", params: { slug } });
    }
  };

  // After the new step's autoFocus, so a field there keeps the keyboard and a step without one lets it go.
  useLayoutEffect(() => {
    if (ready) {
      releaseKeyboard();
    }
  }, [step, ready]);

  const slide = useSlide(step, ready);
  const visibleHeight = useVisibleHeight();

  if (!ready) {
    return null;
  }

  if (step !== asked) {
    return <Navigate to="/e/$slug/join/$step" params={{ slug, step }} search replace />;
  }

  const recover = (email?: string) => {
    const target = (email ?? answers.email).trim();

    signIn.reset(target);
    setRecoveryOpen(true);

    if (email !== undefined && target !== "") {
      void signIn.sendOtp(target);
    }
  };

  const shared = { competition, store, answers, steps, onDone: advance };
  const at = steps.indexOf(step);

  return (
    <div
      className="flex min-h-svh flex-col bg-muted data-keyboard:scroll-pb-28 data-keyboard:overflow-y-auto"
      data-keyboard={visibleHeight ? "" : undefined}
      style={visibleHeight ? { height: visibleHeight, minHeight: 0 } : undefined}
    >
      <header className="mx-auto flex w-full max-w-md items-center gap-2 px-2 pt-2 sm:px-3">
        <Button data-variant="ghost" aria-label={m.live_entry_back()} className="size-11 shrink-0" onClick={back}>
          <IconChevronLeft aria-hidden size={24} />
        </Button>
        <Progress
          value={at + 1}
          max={steps.length}
          aria-label={m.live_entry_step_of({ at: at + 1, total: steps.length })}
          className="flex flex-1 gap-1.5 pe-13"
        >
          {steps.map((each, index) => (
            <span key={each} aria-hidden className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/10">
              <span
                data-done={index <= at ? "" : undefined}
                className="block size-full origin-left scale-x-0 rounded-full bg-foreground transition-transform duration-250 ease-(--ease-snappy) data-done:scale-x-100 rtl:origin-right motion-reduce:scale-x-100 motion-reduce:opacity-0 motion-reduce:transition-opacity motion-reduce:data-done:opacity-100"
              />
            </span>
          ))}
        </Progress>
      </header>
      <main ref={slide} className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-5 sm:px-5">
        <p className="mb-2 truncate text-center text-sm text-muted-foreground">{competition.name}</p>
        {step === "number" && (
          <NumberStep key={step} {...shared} fromCard={fromCard} signedIn={!!session} onRecover={() => recover()} />
        )}
        {step === "you" && <YouStep key={step} {...shared} signedIn={!!session} onRecover={recover} />}
        {step === "list-number" && <ListNumberStep key={step} {...shared} />}
        {(step === "class" || step === "division") && <ChoiceStep key={step} {...shared} kind={step} />}
        {step === "confirm" && (
          <ConfirmStep
            key={step}
            {...shared}
            signedInAs={session ?? null}
            onRefused={refuse}
            onEntered={() => void navigate({ to: "/e/$slug", params: { slug }, replace: true })}
          />
        )}
      </main>
      <EntryRecoverySheet open={recoveryOpen} onOpenChange={setRecoveryOpen} signIn={signIn} />
    </div>
  );
}

// Each new step slides in a short way from the side it comes from, and only fades in when motion is reduced. It's
// seen a handful of times per person, and says which way they went. A new step cancels the slide still running, so
// quick taps never queue up. Arriving from the landing slides in too; a reload or a server render doesn't.
function useSlide(step: EntryStep, ready: boolean) {
  const ref = useRef<HTMLElement>(null);
  const previous = useRef<EntryStep | null>(null);
  const [navigatedHere] = useState(ready);

  useLayoutEffect(() => {
    if (!ref.current) {
      return;
    }

    const from = previous.current;
    previous.current = step;

    if (from === step || (from === null && !navigatedHere)) {
      return;
    }

    const forward = from === null || ENTRY_STEPS.indexOf(step) > ENTRY_STEPS.indexOf(from);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    for (const running of ref.current.getAnimations()) {
      running.cancel();
    }

    ref.current.animate(
      reduced
        ? { opacity: [0, 1] }
        : { opacity: [0, 1], transform: [`translateX(${forward ? 20 : -20}px)`, "translateX(0)"] },
      // --ease-snappy, which WAAPI can't read from CSS.
      { duration: 200, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
    );
  }, [step, ready, navigatedHere]);

  return ref;
}

// The on-screen keyboard covers the bottom of the page without resizing it, on iOS and by default on Android. While
// it's up the page shrinks to what's still visible and scrolls inside, so the way on sits right above the keys.
function useVisibleHeight() {
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const viewport = window.visualViewport;

    if (!viewport) {
      return;
    }

    const measure = () => {
      // A pinch zoom shrinks the visual viewport too; only a keyboard-sized cover at no zoom counts.
      const covered = window.innerHeight - viewport.height;

      const up = viewport.scale === 1 && covered > 120;

      setHeight(up ? Math.round(viewport.height) : null);

      // iOS scrolls the page to show the focused field; the page already fits above the keys, so it goes back.
      if (up) {
        window.scrollTo(0, 0);
      }
    };

    measure();
    viewport.addEventListener("resize", measure);

    return () => viewport.removeEventListener("resize", measure);
  }, []);

  return height;
}
