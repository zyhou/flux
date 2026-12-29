export type Span = { start: number; end: number; label: string; count: number };

export type Model = {
  start: number;
  end: number;
  total: number;
  /** Tall pale columns: months of a year, or years. */
  columns: Span[];
  /** Small bars: weeks of a year, or months. */
  bars: Span[];
  /** Read dates inside the period, in milliseconds. */
  reads: number[];
};

const month = new Intl.DateTimeFormat("en-US", { month: "short" });
const at = (year: number, monthIndex: number, day = 1) => new Date(year, monthIndex, day).getTime();

function span(reads: number[], start: number, end: number, label: string): Span {
  return { start, end, label, count: reads.filter((t) => t >= start && t < end).length };
}

const months = (reads: number[], year: number) =>
  Array.from({ length: 12 }, (_, m) => {
    const name = month.format(at(year, m));
    return span(reads, at(year, m), at(year, m + 1), name.charAt(0).toUpperCase() + name.slice(1));
  });

/** Week n is the n-th run of seven days from 1 January; week 52 also takes the last one or two days. */
const weeks = (reads: number[], year: number) =>
  Array.from({ length: 52 }, (_, w) =>
    span(reads, at(year, 0, 1 + 7 * w), w === 51 ? at(year + 1, 0) : at(year, 0, 8 + 7 * w), String(w + 1)),
  );

/** Groups read dates in the local time zone, over one year or, with a null year, from firstYear to lastYear. */
export function buildModel(all: number[], year: number | null, firstYear: number, lastYear: number): Model {
  const from = year ?? firstYear;
  const to = year ?? lastYear;
  const start = at(from, 0);
  const end = at(to + 1, 0);
  const reads = all.filter((t) => t >= start && t < end);
  const years = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return {
    start,
    end,
    total: reads.length,
    reads,
    columns: year === null ? years.map((y) => span(reads, at(y, 0), at(y + 1, 0), String(y))) : months(reads, year),
    bars:
      year === null
        ? years.flatMap((y) => months(reads, y).map((m, i) => ({ ...m, label: String(i + 1) })))
        : weeks(reads, year),
  };
}
