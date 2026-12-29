import { useState } from "react";
import { cn } from "@/lib/utils";
import type { Site } from "./api";

const COLORS = [
  "bg-red-100 text-red-700",
  "bg-amber-100 text-amber-800",
  "bg-emerald-100 text-emerald-800",
  "bg-sky-100 text-sky-800",
  "bg-indigo-100 text-indigo-700",
  "bg-pink-100 text-pink-700",
];

/** The favicon kept by the server, or a colored initial. No request leaves the browser for the site. */
export function SiteMark({ site, className }: { site: Site; className?: string }) {
  const [broken, setBroken] = useState(false);
  const box = cn("size-3.5 shrink-0 rounded-[3px]", className);
  if (site.hasIcon && !broken) {
    return (
      <img src={`/api/sites/${site.id}/icon`} alt="" loading="lazy" className={box} onError={() => setBroken(true)} />
    );
  }
  const initial = site.title.match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase() ?? "?";
  const color = COLORS[Array.from(site.title).reduce((n, c) => n + (c.codePointAt(0) ?? 0), 0) % COLORS.length];
  return (
    <span aria-hidden className={cn(box, "grid place-items-center text-[9px] font-semibold", color)}>
      {initial}
    </span>
  );
}
