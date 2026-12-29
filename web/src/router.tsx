import { noop, type QueryClient } from "@tanstack/react-query";
import {
  createHashHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
  redirect,
  retainSearchParams,
  type RouterHistory,
} from "@tanstack/react-router";
import { AllPage } from "./all-page";
import { InactivePage } from "./inactive-sites";
import { Layout } from "./layout";
import { PageHeader } from "./page-header";
import { articleQueries, siteQueries, statsQueries } from "./queries";
import { toFilter, validateSearch, type Search } from "./search";
import { SitePage } from "./site-page";
import { TagPage } from "./tag-page";

// Loaders start the requests without waiting for them: each page shows its own loading and error states.
const prefetchArticles = (client: QueryClient, base: { siteId?: number; tag?: string }, search: Search) =>
  void client.infiniteQuery({ ...articleQueries.list(toFilter(base, search)), staleTime: "static" }).catch(noop);

const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: Layout,
  // The article filter follows from one page to the next.
  search: { middlewares: [retainSearchParams<Search>(["q", "unread"])] },
  loader: ({ context }) => void context.queryClient.query({ ...siteQueries.list(), staleTime: "static" }).catch(noop),
});

const articleRoute = {
  getParentRoute: () => rootRoute,
  validateSearch,
  loaderDeps: ({ search }: { search: Search }) => search,
};

const allRoute = createRoute({
  ...articleRoute,
  path: "/",
  loader: ({ context, deps }) => prefetchArticles(context.queryClient, {}, deps),
  component: AllPage,
});

const siteRoute = createRoute({
  ...articleRoute,
  path: "/site/$siteId",
  params: {
    parse: ({ siteId }) => ({ siteId: Number(siteId) }),
    stringify: ({ siteId }) => ({ siteId: String(siteId) }),
  },
  beforeLoad: ({ params }) => {
    if (!Number.isInteger(params.siteId)) throw redirect({ to: "/", replace: true });
  },
  loader: ({ context, params, deps }) => prefetchArticles(context.queryClient, { siteId: params.siteId }, deps),
  component: SitePage,
});

const tagRoute = createRoute({
  ...articleRoute,
  path: "/tag/$tag",
  loader: ({ context, params, deps }) => prefetchArticles(context.queryClient, { tag: params.tag }, deps),
  component: TagPage,
});

const inactiveRoute = createRoute({ getParentRoute: () => rootRoute, path: "/inactive", component: InactivePage });

const statsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/stats",
  loader: ({ context }) => void context.queryClient.query({ ...statsQueries.reads(), staleTime: "static" }).catch(noop),
  // The charts library is only downloaded when the stats page is opened.
  component: lazyRouteComponent(() => import("./stats"), "StatsPage"),
  pendingComponent: () => (
    <>
      <PageHeader title="Articles read" />
      <p className="p-10 text-center text-muted-foreground">Loading…</p>
    </>
  ),
});

const unknownRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "$",
  beforeLoad: () => {
    throw redirect({ to: "/", replace: true });
  },
});

const routeTree = rootRoute.addChildren([allRoute, siteRoute, tagRoute, inactiveRoute, statsRoute, unknownRoute]);

/** Addresses live in the hash, so the server has a single page to serve. */
export const createAppRouter = (queryClient: QueryClient, history: RouterHistory = createHashHistory()) =>
  createRouter({
    routeTree,
    history,
    context: { queryClient },
    // Hovering a link starts loading its page. TanStack Query alone decides what is fresh.
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
  });

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
