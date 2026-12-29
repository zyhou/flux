/** The article filter kept in the address. */
export type Search = { q?: string | undefined; unread?: true | undefined };

// Both keys are always returned: the router lays the result over the raw address, so this drops bad values.
export function validateSearch(raw: Record<string, unknown>): Search {
  // The router reads `?q=2024` typed by hand as a number.
  const q = typeof raw.q === "string" || typeof raw.q === "number" ? String(raw.q) : "";
  return { q: q || undefined, unread: raw.unread === true ? true : undefined };
}

/** What the articles of a page are asked for: its own restriction, narrowed by the address. */
export const toFilter = (base: { siteId?: number; tag?: string }, { q, unread }: Search) => ({
  ...base,
  q: q?.trim() || undefined,
  unread,
});
