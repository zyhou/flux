import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { createAppRouter } from "./router";
import { validateSearch } from "./search";

// Loaders only start requests, which fail here without a server: nothing waits for them.
async function open(address: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createAppRouter(client, createMemoryHistory({ initialEntries: [address] }));
  await router.load();
  const match = router.state.matches.at(-1);
  return { route: match?.routeId, params: match?.params, search: match?.search };
}

describe("routes", () => {
  it("gives each address its route and params", async () => {
    expect((await open("/")).route).toBe("/");
    expect((await open("/inactive")).route).toBe("/inactive");
    expect((await open("/stats")).route).toBe("/stats");
    expect(await open("/site/12")).toMatchObject({ route: "/site/$siteId", params: { siteId: 12 } });
    expect(await open("/tag/a%2Fb%20%231")).toMatchObject({ route: "/tag/$tag", params: { tag: "a/b #1" } });
  });

  it("reads the article filter from the address, ignoring bad values", async () => {
    expect((await open("/?q=rust&unread=true")).search).toEqual({ q: "rust", unread: true });
    expect(validateSearch({ q: 2024 })).toEqual({ q: "2024" });
    expect(validateSearch({ q: [1], unread: "yes" })).toEqual({});
  });
});
