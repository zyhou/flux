const format = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeStyle: "short" });

/** The full date and time shown when hovering a shortened one. */
export const exactDate = (date: string | number) => format.format(new Date(date));
