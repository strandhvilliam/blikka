import type { SponsorLogoContentType } from "@/api/sponsors.ts";

export const MAX_SPONSOR_LOGO_BYTES = 5 * 1024 * 1024;

export const SPONSOR_LOGO_ACCEPT = "image/svg+xml,image/png,image/webp,image/jpeg,.svg,.png,.webp,.jpg,.jpeg";

export const detectSponsorLogoContentType = (file: File): SponsorLogoContentType | null => {
  const mime = file.type.toLowerCase();

  if (mime === "image/svg+xml") {
    return "image/svg+xml";
  }

  if (mime === "image/png") {
    return "image/png";
  }

  if (mime === "image/webp") {
    return "image/webp";
  }

  if (mime === "image/jpeg" || mime === "image/jpg") {
    return "image/jpeg";
  }

  const lower = file.name.toLowerCase();

  if (lower.endsWith(".svg")) {
    return "image/svg+xml";
  }

  if (lower.endsWith(".png")) {
    return "image/png";
  }

  if (lower.endsWith(".webp")) {
    return "image/webp";
  }

  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
    return "image/jpeg";
  }

  return null;
};

export const normalizeWebsiteUrl = (raw: string): string | null => {
  const trimmed = raw.trim();

  if (!trimmed) {
    return null;
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return trimmed;
  }

  return `https://${trimmed}`;
};

export const validateWebsiteUrl = (raw: string) => {
  const normalized = normalizeWebsiteUrl(raw);

  if (normalized === null) {
    return { ok: true as const, url: null };
  }

  try {
    const parsed = new URL(normalized);

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false as const, error: "Website URL must start with http:// or https://." };
    }

    if (!parsed.hostname) {
      return { ok: false as const, error: "Enter a valid website URL." };
    }

    return { ok: true as const, url: normalized };
  } catch {
    return { ok: false as const, error: "Enter a valid website URL." };
  }
};

export const displayHost = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return url;
  }
};
