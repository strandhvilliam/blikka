import { type Locale, useLocale } from "@/lib/locale.ts";

const en = {
  language: "Language",
  from: (at: string) => `From ${at}`,
  until: (at: string) => `Until ${at}`,
  terms: "I accept the terms and conditions",
  termsMissing: "Accept the terms to continue.",
  google: "Continue with Google",
  guest: "Continue as guest",
  guestKept: "As a guest, you can only come back on this phone.",
  continueAs: (name: string) => `Continue as ${name}`,
  notYou: "Not you?",
  signOut: "Sign out",
  agreeing: "By continuing you agree to Blikka's terms and privacy policy.",
};

const sv: typeof en = {
  language: "Språk",
  from: (at) => `Från ${at}`,
  until: (at) => `Till ${at}`,
  terms: "Jag godkänner villkoren",
  termsMissing: "Godkänn villkoren för att fortsätta.",
  google: "Fortsätt med Google",
  guest: "Fortsätt som gäst",
  guestKept: "Som gäst kan du bara komma tillbaka på den här telefonen.",
  continueAs: (name) => `Fortsätt som ${name}`,
  notYou: "Inte du?",
  signOut: "Logga ut",
  agreeing: "Genom att fortsätta godkänner du Blikkas villkor och integritetspolicy.",
};

const messages = { en, sv } satisfies Record<Locale, typeof en>;

export const useMessages = () => messages[useLocale()];
