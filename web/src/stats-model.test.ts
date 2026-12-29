import { describe, expect, it } from "vitest";
import { buildCalendar, level } from "./stats-model";

const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime();
const today = new Date(2026, 0, 10, 9);

describe("calendar", () => {
  it("counts the current year up to today", () => {
    const reads = [at(2025, 12, 31), at(2026, 1, 1), at(2026, 1, 7), at(2026, 1, 8), at(2026, 1, 9), at(2026, 1, 9)];
    const c = buildCalendar(reads, 2026, today);
    expect([c.days.length, c.offset, c.total, c.activeDays, c.record]).toEqual([10, 3, 5, 4, 2]);
    // Nothing read yet today: the run of the 7th to the 9th still stands.
    expect(c.streak).toBe(3);
    expect(c.months).toEqual([{ label: "Jan", week: 0 }]);
    expect(buildCalendar([at(2026, 1, 8)], 2026, today).streak).toBe(0);
  });

  it("gives the best run of a past year", () => {
    const reads = [at(2025, 3, 1), at(2025, 3, 2), at(2025, 3, 3), at(2025, 6, 1), at(2025, 12, 31)];
    const c = buildCalendar(reads, 2025, today);
    expect([c.days.length, c.streak, c.months.length]).toEqual([365, 3, 12]);
  });

  it("shades by the number of reads", () => {
    expect([0, 1, 2, 3, 4, 5, 8, 9].map(level)).toEqual([0, 1, 1, 2, 2, 3, 3, 4]);
  });
});
