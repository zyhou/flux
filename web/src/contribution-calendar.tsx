import { useState } from "react";
import { cn } from "@/lib/utils";
import { type Calendar, type Day, level } from "./stats-model";

const SHADES = ["bg-[#f0f0f0]", "bg-[#d6dcf2]", "bg-[#a9b4da]", "bg-[#6c7cbf]", "bg-[#35478f]"];
const dayName = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" });

function countArticles(count: number) {
  if (count === 0) return "No article";
  return count === 1 ? "1 article" : `${count} articles`;
}

function describeDay({ date, count }: Day) {
  return `${countArticles(count)} read on ${dayName.format(date)}`;
}

/** One square a day, weeks as columns, Monday first. */
export function ContributionCalendar({ calendar }: { calendar: Calendar }) {
  const [picked, setPicked] = useState<Day | null>(null);
  const weeks = { gridTemplateColumns: "repeat(53, minmax(0, 1fr))" };

  return (
    <div className="text-xs text-muted-foreground">
      <div className="overflow-x-auto">
        <div className="grid min-w-[680px] grid-cols-[28px_minmax(0,1fr)] gap-y-1">
          <div className="col-start-2 grid gap-[3px]" style={weeks}>
            {calendar.months.map((m) => (
              <span key={m.label} className="row-start-1 w-0 whitespace-nowrap" style={{ gridColumnStart: m.week + 1 }}>
                {m.label}
              </span>
            ))}
          </div>
          <div className="grid grid-rows-7 items-center gap-[3px]" aria-hidden>
            <span className="row-start-1">Mon</span>
            <span className="row-start-3">Wed</span>
            <span className="row-start-5">Fri</span>
          </div>
          <div className="grid grid-flow-col grid-rows-7 gap-[3px]" style={weeks}>
            {calendar.days.map((d, i) => (
              <button
                key={d.date.getTime()}
                type="button"
                className={cn(
                  "aspect-square w-full cursor-pointer rounded-[3px] border border-black/5 focus-visible:outline-2",
                  SHADES[level(d.count)],
                  picked?.date.getTime() === d.date.getTime() && "border-foreground",
                )}
                style={i === 0 ? { gridRowStart: calendar.offset + 1 } : undefined}
                title={describeDay(d)}
                aria-label={describeDay(d)}
                onClick={() => setPicked(d)}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <output>{picked ? describeDay(picked) : "Click a day for details."}</output>
        <span className="flex items-center gap-1" aria-hidden>
          Less
          {SHADES.map((shade) => (
            <i key={shade} className={cn("size-3 rounded-[3px]", shade)} />
          ))}
          More
        </span>
      </div>
    </div>
  );
}
