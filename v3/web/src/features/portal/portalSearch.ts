// ?email= comes from a guest's finished page, so signing in starts with the email they registered with.
export type PortalSearch = { email?: string };

// What the router hands over for a value in the URL: it has read ?email=42 as a number and ?email=true as a boolean.
type SearchValue = string | number | boolean | null | undefined;

export const parsePortalSearch = (search: Readonly<Record<string, SearchValue>>): PortalSearch => {
  const email = String(search.email ?? "");

  return email.includes("@") ? { email } : {};
};
