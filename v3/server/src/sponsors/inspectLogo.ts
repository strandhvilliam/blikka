import { inspectBrandImageBytes } from "../media/inspectImage.ts";
import type { SponsorLogoContentType } from "./schemas.ts";

export const inspectSponsorLogoBytes = (bytes: Uint8Array): SponsorLogoContentType | null =>
  inspectBrandImageBytes(bytes);
