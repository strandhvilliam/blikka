const RESERVED_EVENT_SLUGS: ReadonlySet<string> = new Set(["new"]);

export const slugOf = (name: string): string => {
  const base =
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 60)
      .replace(/^-+|-+$/g, "") || "event";

  return RESERVED_EVENT_SLUGS.has(base) ? `${base}-event` : base;
};
