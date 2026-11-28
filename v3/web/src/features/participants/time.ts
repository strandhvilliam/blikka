// "18:44", in the event's time zone.
export const clock = (at: Date | string, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone, timeStyle: "short" }).format(new Date(at));
