import { useMutation } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@xstate/store-react";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { isTryingAsGuest } from "@/api/caller.ts";
import { ApiError, errorText, isApiError } from "@/api/client.ts";
import { type LiveCompetition, registerMutation, useRememberedGuest } from "@/api/live.ts";
import { ChoiceCards } from "@/components/ChoiceCards.tsx";
import { FormError } from "@/components/FormError.tsx";
import { ReferenceInput } from "@/components/ReferenceInput.tsx";
import { parseReference } from "@/lib/reference.ts";
import { detailsForm } from "./registration.logic.ts";
import type { RegistrationStore } from "./registration.store.ts";

const route = getRouteApi("/e/$slug");

const registerError = (error: Error, signedIn: boolean) =>
  errorText(
    error,
    {
      RegistrationClosed: "Registration has closed.",
      // A guest can get back in by signing in with that email. Someone signed in already is that email.
      AlreadyRegistered: signedIn
        ? "Your email is already registered for this event. Ask the organizer for help."
        : "That email is already registered. Go back and continue with Google using it to get back in.",
      ClassRequired: "Pick a class.",
      ClassNotFound: "Pick a class.",
      DivisionRequired: "Pick a division.",
      DivisionNotFound: "Pick a division.",
      ReferenceTaken: "Someone just registered with that number. Check your card, or ask the crew.",
      RegistrationMismatch: "That email and number don't match. Check both, or ask the crew.",
    },
    "Couldn't register. Try again.",
  );

// claim: an organizer added someone with this number in advance. Their name, class and division may already be set,
// so the form asks only for the email, and for a class or division only if the server says one is still open.
export function RegisterForm({
  competition,
  store,
  reference,
  claim,
}: {
  competition: LiveCompetition;
  store: RegistrationStore;
  reference: number | null;
  claim: boolean;
}) {
  const { session: signedIn } = route.useRouteContext();
  const session = isTryingAsGuest(competition.id) ? null : signedIn;
  const register = useMutation(registerMutation(competition.id));
  const remembered = useRememberedGuest();
  const picked = useSelector(store, (snapshot) => snapshot.context);
  const name = picked.typedName ?? remembered.name;
  const email = picked.typedEmail ?? remembered.email;
  const guest = session ? null : { name: claim ? "" : name.trim(), email: email.trim() };

  const form = detailsForm(competition, picked.askedFor, {
    claim,
    guest,
    reference,
    listNumber: parseReference(competition.reference_prefix, picked.listNumber),
    classId: picked.classId,
    divisionId: picked.divisionId,
  });

  // ReferenceRequired isn't shown as an error: the form answers it by asking for the number.
  const error =
    picked.failure && !isApiError(picked.failure, "ReferenceRequired") && registerError(picked.failure, !!session);

  const submit = () =>
    register.mutate(
      { guest, classId: picked.classId, divisionId: picked.divisionId, reference: form.reference },
      {
        onError: (failure) =>
          store.trigger.refused({ failure, tag: failure instanceof ApiError ? failure.tag : undefined }),
      },
    );

  return (
    <div className="flex flex-col gap-6">
      {form.showsClasses && (
        <div className="flex flex-col gap-3 text-left">
          <p id="register-class" className="font-medium">
            Your class
          </p>
          <ChoiceCards
            labelledBy="register-class"
            value={picked.classId}
            onChange={(classId) => store.trigger.classPicked({ classId })}
            options={competition.classes.map((c) => ({ value: c.id, label: c.name, description: c.description }))}
          />
        </div>
      )}
      {form.showsDivisions && (
        <div className="flex flex-col gap-3 text-left">
          <p id="register-division" className="font-medium">
            Your division
          </p>
          <ChoiceCards
            labelledBy="register-division"
            value={picked.divisionId}
            onChange={(divisionId) => store.trigger.divisionPicked({ divisionId })}
            options={competition.divisions.map((d) => ({ value: d.id, label: d.name }))}
          />
        </div>
      )}
      {session ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground wrap-anywhere">
            Signed in as {session.user.name || session.user.email}
          </p>
          <Button data-variant="solid" disabled={register.isPending || form.incomplete} onClick={submit}>
            Register
          </Button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {!claim && (
            <Input
              aria-label="Name"
              placeholder="Your name"
              autoComplete="name"
              required
              maxLength={100}
              value={name}
              onValueChange={(name) => store.trigger.nameChanged({ name })}
            />
          )}
          <Input
            type="email"
            aria-label="Email"
            placeholder="you@example.com"
            autoComplete="email"
            required
            maxLength={254}
            value={email}
            onValueChange={(email) => store.trigger.emailChanged({ email })}
          />
          {form.showsListNumber && (
            <Field className="text-left">
              <FieldLabel>Your participant number</FieldLabel>
              <ReferenceInput
                autoFocus
                prefix={competition.reference_prefix}
                value={picked.listNumber}
                onChange={(listNumber) => store.trigger.listNumberChanged({ listNumber })}
              />
              <FieldDescription>
                You're on the list. Type the participant number from your ticket or card.
              </FieldDescription>
            </Field>
          )}
          <Button type="submit" data-variant="solid" disabled={register.isPending || form.incomplete}>
            {claim ? "Register" : "Register as a guest"}
          </Button>
        </form>
      )}
      <FormError>{error}</FormError>
    </div>
  );
}
