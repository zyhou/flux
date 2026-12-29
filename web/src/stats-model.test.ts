import { describe, expect, it } from "vitest";
import { buildModel } from "./stats-model";

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime();
const reads = [day(2025, 12, 31), day(2026, 1, 1), day(2026, 1, 8), day(2026, 12, 31)];

describe("buildModel", () => {
  it("groups one year by month and week", () => {
    const model = buildModel(reads, 2026, 2025, 2026);
    expect(model.total).toBe(3);
    expect(model.columns.map((c) => c.count)).toEqual([2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    expect(model.bars).toHaveLength(52);
    expect([model.bars[0]?.count, model.bars[1]?.count, model.bars[51]?.count]).toEqual([1, 1, 1]);
  });

  it("groups all years by year and month", () => {
    const model = buildModel(reads, null, 2025, 2026);
    expect(model.columns.map((c) => [c.label, c.count])).toEqual([
      ["2025", 1],
      ["2026", 3],
    ]);
    expect(model.bars).toHaveLength(24);
  });
});
