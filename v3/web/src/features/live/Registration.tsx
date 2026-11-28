import { useQuery } from "@tanstack/react-query";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useSelector, useStore } from "@xstate/store-react";
import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import {
  type LiveCompetition,
  acceptTerms,
  forgetTerms,
  hasAcceptedTerms,
  myParticipantQuery,
  referenceStateQuery,
} from "@/api/live.ts";
import { ReferenceInput } from "@/components/ReferenceInput.tsx";
import { formatReference, parseReference } from "@/lib/reference.ts";
import { windowState } from "@/lib/window.ts";
import { RegisterForm } from "./RegisterForm.tsx";
import { registrationStep } from "./registration.logic.ts";
import { registrationStore } from "./registration.store.ts";
import { Welcome } from "./Welcome.tsx";
import { YourRegistration } from "./YourRegistration.tsx";

const route = getRouteApi("/e/$slug");

export function Registration({ competition }: { competition: LiveCompetition }) {
  const { number, start } = route.useSearch();
  const navigate = useNavigate();
  const { data: participant } = useQuery(myParticipantQuery(competition.id));

  const store = useStore(registrationStore, {
    termsAccepted: hasAcceptedTerms(competition.id),
    saveTerms: (accepted) => (accepted ? acceptTerms : forgetTerms)(competition.id),
  });

  const termsAccepted = useSelector(store, (snapshot) => snapshot.context.termsAccepted);

  const known = {
    participant,
    closed: windowState(competition) === "closed",
    pastWelcome: start === true && termsAccepted,
    typed: competition.reference_mode === "typed",
    number,
  };

  // Only the number step looks the number up, so the step is worked out without the lookup first.
  const lookup = useQuery({
    ...referenceStateQuery(competition.id, number ?? 0),
    enabled: number !== undefined && registrationStep({ ...known, lookup: undefined }).step === "number",
  });

  const at = registrationStep({ ...known, lookup: number === undefined ? undefined : lookup.data?.state });

  // The number lives in the URL.
  const choose = (next: number | undefined) => {
    store.trigger.numberChosen();
    void navigate({
      to: "/e/$slug",
      params: { slug: competition.slug },
      search: (search) => ({ ...search, number: next }),
      replace: true,
    });
  };

  if (at.step === "loading" || at.step === "closed") {
    return null;
  }

  if (at.step === "welcome") {
    return <Welcome competition={competition} store={store} />;
  }

  if (at.step === "registered") {
    return <YourRegistration competition={competition} participant={at.participant} />;
  }

  if (at.step === "number") {
    return (
      <NumberStep
        key={number}
        competition={competition}
        number={number}
        taken={at.taken}
        checking={lookup.isFetching}
        failed={lookup.isError}
        onSubmit={choose}
      />
    );
  }

  if (at.reference === null) {
    return <RegisterForm competition={competition} store={store} reference={null} claim={false} />;
  }

  // The lookup said the number can be used, so the usual form follows with the number on top.
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col items-center gap-1 rounded-xl border border-border px-4 py-3">
        <p className="text-sm text-muted-foreground">Your participant number</p>
        <p className="font-mono text-3xl font-semibold tabular-nums">{formatReference(competition, at.reference)}</p>
        <button
          type="button"
          className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
          onClick={() => choose(undefined)}
        >
          Use another number
        </button>
      </div>
      {at.claim && (
        <p className="text-sm text-muted-foreground">You're on the list. Use the email you signed up with.</p>
      )}
      <RegisterForm competition={competition} store={store} reference={at.reference} claim={at.claim} />
    </div>
  );
}

function NumberStep({
  competition,
  number,
  taken,
  checking,
  failed,
  onSubmit,
}: {
  competition: LiveCompetition;
  number: number | undefined;
  taken: boolean;
  checking: boolean;
  failed: boolean;
  onSubmit: (reference: number) => void;
}) {
  const [text, setText] = useState(number ? String(number) : "");
  const reference = parseReference(competition.reference_prefix, text);
  const shown = number !== undefined && reference === number;

  return (
    <form
      className="flex flex-col gap-3 text-left"
      onSubmit={(e) => {
        e.preventDefault();

        if (reference !== null) {
          onSubmit(reference);
        }
      }}
    >
      <Field invalid={(shown && taken) || (text !== "" && reference === null) ? true : undefined}>
        <FieldLabel>Your participant number</FieldLabel>
        <ReferenceInput autoFocus prefix={competition.reference_prefix} value={text} onChange={setText} />
        {shown && taken ? (
          <FieldError>
            {formatReference(competition, number)} is already registered. If that's you, sign in, or open this page on
            the phone you registered with. If not, check your card or ask the crew.
          </FieldError>
        ) : text !== "" && reference === null ? (
          <FieldError>Numbers start at 1.</FieldError>
        ) : shown && failed ? (
          <FieldError>Couldn't check the number. Try again.</FieldError>
        ) : (
          <FieldDescription>The number on your participant card. No card? Ask the crew.</FieldDescription>
        )}
      </Field>
      <Button type="submit" data-variant="solid" disabled={reference === null || checking}>
        Continue
      </Button>
    </form>
  );
}
