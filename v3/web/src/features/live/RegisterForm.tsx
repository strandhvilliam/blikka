import { useMutation } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useReducer, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Separator } from "@ui-sdk/react/separator";
import { authClient } from "@/api/authClient.ts";
import { isTryingAsGuest } from "@/api/caller.ts";
import { ApiError, errorText, isApiError } from "@/api/client.ts";
import { type GuestDetails, type LiveCompetition, registerMutation, rememberedGuest } from "@/api/live.ts";
import { ChoiceCards } from "@/components/ChoiceCards.tsx";
import { FormError } from "@/components/FormError.tsx";
import { ReferenceInput } from "@/components/ReferenceInput.tsx";
import { parseReference } from "@/lib/reference.ts";
import { asksAfter, detailsAsks, detailsForm } from "./registration.logic.ts";

const route = getRouteApi("/e/$slug");

const registerError = (error: Error, signedIn: boolean) =>
  errorText(
    error,
    {
      RegistrationClosed: "Registration has closed.",
      // A guest can get back in by signing in with that email. Someone signed in already is that email.
      AlreadyRegistered: signedIn
        ? "Your email is already registered for this event. Ask the organizer for help."
        : "That email is already registered. Continue with Google using it to get back in.",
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
  reference,
  claim,
}: {
  competition: LiveCompetition;
  reference: number | null;
  claim: boolean;
}) {
  const { session: signedIn } = route.useRouteContext();
  const session = isTryingAsGuest(competition.id) ? null : signedIn;
  const register = useMutation(registerMutation(competition.id));
  const [name, setName] = useState(() => rememberedGuest().name);
  const [email, setEmail] = useState(() => rememberedGuest().email);
  const [classId, setClassId] = useState<string | null>(null);
  const [divisionId, setDivisionId] = useState<string | null>(null);
  const [asks, refused] = useReducer(asksAfter, claim, detailsAsks);
  // In an event that assigns numbers, a guest whose email an organizer added in advance proves it's them with the
  // number from their ticket or card.
  const [listNumber, setListNumber] = useState("");

  const form = detailsForm(competition, asks, {
    reference,
    listNumber: parseReference(competition.reference_prefix, listNumber),
    classId,
    divisionId,
  });

  // ReferenceRequired isn't shown as an error: the form answers it by asking for the number.
  const error =
    register.error && !isApiError(register.error, "ReferenceRequired") && registerError(register.error, !!session);

  const submit = (guest: GuestDetails | null) =>
    register.mutate(
      { guest, classId, divisionId, reference: form.reference },
      { onError: (failure) => refused(failure instanceof ApiError ? failure.tag : undefined) },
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
            value={classId}
            onChange={(next) => {
              setClassId(next);
              register.reset();
            }}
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
            value={divisionId}
            onChange={(next) => {
              setDivisionId(next);
              register.reset();
            }}
            options={competition.divisions.map((d) => ({ value: d.id, label: d.name }))}
          />
        </div>
      )}
      {session ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground wrap-anywhere">
            Signed in as {session.user.name || session.user.email}
          </p>
          <Button data-variant="solid" disabled={register.isPending || form.incomplete} onClick={() => submit(null)}>
            Register
          </Button>
        </div>
      ) : (
        <>
          <Button onClick={() => authClient.signIn.social({ provider: "google", callbackURL: window.location.href })}>
            Continue with Google
          </Button>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <Separator className="flex-1" />
            or register as a guest
            <Separator className="flex-1" />
          </div>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit({ name: claim ? "" : name.trim(), email: email.trim() });
            }}
            onChange={() => register.isError && register.reset()}
          >
            {!claim && (
              <Input
                aria-label="Name"
                placeholder="Your name"
                autoComplete="name"
                required
                maxLength={100}
                value={name}
                onValueChange={setName}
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
              onValueChange={setEmail}
            />
            {asks.listNumber && (
              <Field className="text-left">
                <FieldLabel>Your participant number</FieldLabel>
                <ReferenceInput
                  autoFocus
                  prefix={competition.reference_prefix}
                  value={listNumber}
                  onChange={setListNumber}
                />
                <FieldDescription>
                  You're on the list. Type the participant number from your ticket or card.
                </FieldDescription>
              </Field>
            )}
            <Button
              type="submit"
              data-variant="solid"
              disabled={register.isPending || form.incomplete || (!claim && !name.trim()) || !email.trim()}
            >
              {claim ? "Register" : "Register as a guest"}
            </Button>
          </form>
        </>
      )}
      <FormError>{error}</FormError>
    </div>
  );
}
