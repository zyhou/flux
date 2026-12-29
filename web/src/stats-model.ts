export type Day = { date: Date; count: number };

export type Calendar = {
  year: number;
  /** Every day of the year, up to today for the current one. */
  days: Day[];
  /** Empty cells before 1 January in a week that starts on Monday. */
  offset: number;
  /** Week column, from 0, where each month starts. */
  months: { label: string; week: number }[];
  total: number;
  activeDays: number;
  /** Consecutive days with a read: the ongoing run for the current year, else the longest. */
  streak: number;
  record: number;
};

const month = new Intl.DateTimeFormat("en-US", { month: "short" });

/** Shade of a day, from 0 (nothing read) to 4. */
export const level = (count: number) => [0, 2, 4, 8].filter((limit) => count > limit).length;

function longest(days: Day[]) {
  let best = 0;
  let run = 0;
  for (const d of days) {
    run = d.count ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

// A day without a read yet does not break the run before it is over.
function ongoing(days: Day[]) {
  const ended = days.at(-1)?.count ? days : days.slice(0, -1);
  return ended.length - 1 - ended.findLastIndex((d) => !d.count);
}

/** Counts read dates, in milliseconds, by day of one year in the local time zone. */
export function buildCalendar(reads: number[], year: number, today: Date): Calendar {
  const counts = new Map<string, number>();
  for (const time of reads) {
    const key = new Date(time).toDateString();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const current = year === today.getFullYear();
  const last = current ? new Date(year, today.getMonth(), today.getDate()) : new Date(year, 11, 31);
  const days: Day[] = [];
  // Stepping by calendar day, not by 24 hours, stays right across clock changes.
  for (let n = 1, date = new Date(year, 0, 1); date <= last; date = new Date(year, 0, ++n)) {
    days.push({ date, count: counts.get(date.toDateString()) ?? 0 });
  }
  const offset = (new Date(year, 0, 1).getDay() + 6) % 7;
  return {
    year,
    days,
    offset,
    months: days.flatMap((d, i) =>
      d.date.getDate() === 1 ? [{ label: month.format(d.date), week: Math.floor((i + offset) / 7) }] : [],
    ),
    total: days.reduce((sum, d) => sum + d.count, 0),
    activeDays: days.filter((d) => d.count).length,
    streak: current ? ongoing(days) : longest(days),
    record: Math.max(0, ...days.map((d) => d.count)),
  };
}
