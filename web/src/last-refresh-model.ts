const relative = new Intl.RelativeTimeFormat("en-GB", { style: "short" });

/** The latest fetch among the sites, in epoch milliseconds, or null when none was ever fetched. */
export function latestFetch(sites: { lastFetchedAt: string | null }[]): number | null {
  const times = sites.flatMap((s) => (s.lastFetchedAt ? [Date.parse(s.lastFetchedAt)] : []));
  return times.length ? Math.max(...times) : null;
}

export function refreshLabel(at: number | null, now: number): string {
  if (at === null) return "Never updated";
  // A server clock slightly ahead must not read as the future.
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "Updated just now";
  if (minutes < 60) return `Updated ${relative.format(-minutes, "minute")}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Updated ${relative.format(-hours, "hour")}`;
  return `Updated ${relative.format(-Math.floor(hours / 24), "day")}`;
}
