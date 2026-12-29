export type View =
  | { kind: "all" }
  | { kind: "site"; id: number }
  | { kind: "tag"; tag: string }
  | { kind: "inactive" }
  | { kind: "stats" };

/** Every view has its own address, so that reload, back and bookmarks keep it. */
export function parseHash(hash: string): View {
  const [, page, ...rest] = hash.split("/");
  const value = rest.join("/");
  if (page === "inactive") return { kind: "inactive" };
  if (page === "stats") return { kind: "stats" };
  if (page === "site" && /^\d+$/.test(value)) return { kind: "site", id: Number(value) };
  if (page === "tag" && value) {
    try {
      return { kind: "tag", tag: decodeURIComponent(value) };
    } catch {
      // A hand-typed, badly escaped address.
    }
  }
  return { kind: "all" };
}

export function toHash(view: View): string {
  if (view.kind === "site") return `#/site/${view.id}`;
  if (view.kind === "tag") return `#/tag/${encodeURIComponent(view.tag)}`;
  return view.kind === "all" ? "#/" : `#/${view.kind}`;
}
