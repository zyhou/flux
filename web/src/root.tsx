import { lazy, Suspense, useMemo, useSyncExternalStore } from "react";
import { App } from "./app";
import { parseHash } from "./route";

// The charts library is only downloaded when the stats page is opened.
const Stats = lazy(() => import("./stats").then((m) => ({ default: m.Stats })));

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

/** A handful of views do not need a router: the hash says which one the main pane shows. */
export function Root() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const view = useMemo(() => parseHash(hash), [hash]);
  const stats = view.kind === "stats" && (
    <Suspense fallback={<p className="p-10 text-center text-muted-foreground">Loading…</p>}>
      <Stats />
    </Suspense>
  );
  return <App view={view} stats={stats || undefined} />;
}
