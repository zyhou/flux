import { describe, expect, it } from "vitest";
import { parseHash, toHash, type View } from "./route";

describe("routes", () => {
  it("gives every view an address that leads back to it", () => {
    const views: View[] = [
      { kind: "all" },
      { kind: "inactive" },
      { kind: "stats" },
      { kind: "site", id: 12 },
      { kind: "tag", tag: "web & perf" },
      { kind: "tag", tag: "a/b #1" },
    ];
    for (const view of views) expect(parseHash(toHash(view))).toEqual(view);
  });

  it("shows everything for an unknown address", () => {
    for (const hash of ["", "#/nope", "#/site/x", "#/tag/", "#/tag/%"])
      expect(parseHash(hash)).toEqual({ kind: "all" });
  });
});
