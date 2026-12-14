import { createAuthClient } from "better-auth/client";
import { emailOTPClient } from "better-auth/client/plugins";
import { meta } from "@/lib/meta.ts";

export const authClient = createAuthClient({
  baseURL: typeof document === "undefined" ? undefined : `${meta("api-url")}/auth`,
  plugins: [emailOTPClient()],
});
