import { useEffect, useState } from "react";
import type { Site } from "./api";
import { exactDate } from "./exact-date";
import { latestFetch, refreshLabel } from "./last-refresh-model";

export function LastRefresh({ sites }: { sites: Site[] }) {
  const [now, setNow] = useState(Date.now);
  // The data may not change for a while, but its age does.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const at = latestFetch(sites);
  return (
    <p className="px-3 pb-1 text-[11px] text-muted-foreground">
      {at === null ? (
        refreshLabel(at, now)
      ) : (
        <time dateTime={new Date(at).toISOString()} title={exactDate(at)}>
          {refreshLabel(at, now)}
        </time>
      )}
    </p>
  );
}
