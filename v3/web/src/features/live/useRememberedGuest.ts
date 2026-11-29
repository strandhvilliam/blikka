import { GUEST_DETAILS_KEY, type GuestDetails } from "@/api/live.ts";
import { splitName } from "@/lib/names.ts";
import { stored } from "@/lib/storage.ts";
import { useBrowserValue } from "@/lib/useBrowserValue.ts";

export const useRememberedGuest = (): GuestDetails => {
  const saved = useBrowserValue(() => stored("local", GUEST_DETAILS_KEY), null);

  try {
    const { name, first_name, last_name, email }: Partial<GuestDetails & { name: string }> = JSON.parse(saved ?? "{}");

    if (first_name === undefined && name) {
      return { ...splitName(name), email: email ?? "" };
    }

    return { first_name: first_name ?? "", last_name: last_name ?? "", email: email ?? "" };
  } catch {
    return { first_name: "", last_name: "", email: "" };
  }
};
