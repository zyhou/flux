import { describe, expect, it } from "vitest";
import { latestFetch, refreshLabel } from "./last-refresh-model";

describe("last refresh", () => {
  it("keeps the latest fetch of all sites", () => {
    const sites = [
      { lastFetchedAt: "2026-01-01T10:00:00Z" },
      { lastFetchedAt: null },
      { lastFetchedAt: "2026-01-01T11:00:00Z" },
    ];
    expect(latestFetch(sites)).toBe(Date.parse("2026-01-01T11:00:00Z"));
    expect(latestFetch([{ lastFetchedAt: null }])).toBeNull();
  });

  it("says how long ago", () => {
    const now = Date.parse("2026-01-10T12:00:00Z");
    const ago = (minutes: number) => refreshLabel(now - minutes * 60_000, now).replace(/\s/g, " ");
    expect(refreshLabel(null, now)).toBe("Never updated");
    expect(ago(-1)).toBe("Updated just now");
    expect(ago(12)).toBe("Updated 12 min. ago");
    expect(ago(125)).toBe("Updated 2 hr. ago");
    expect(ago(3 * 24 * 60)).toBe("Updated 3 days ago");
  });
});
