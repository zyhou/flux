import { describe, expect, it } from "vitest";
import { age } from "./age";

describe("age", () => {
  it("uses the largest whole unit", () => {
    const now = Date.parse("2026-01-10T12:00:00Z");
    const ago = (minutes: number) => age(new Date(now - minutes * 60_000).toISOString(), now);
    expect([ago(-5), ago(0), ago(12), ago(11 * 60 + 59), ago(5 * 24 * 60)]).toEqual(["now", "now", "12m", "11h", "5d"]);
  });
});
