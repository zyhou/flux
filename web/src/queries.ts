import type { InfiniteData } from "@tanstack/react-query";
import {
  infiniteQueryOptions,
  mutationOptions,
  queryOptions,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import type { Filter, Page, Site } from "./api";
import { api } from "./api";

// Query and mutation options are the unit of reuse: callers pass them to TanStack Query, adding `select` and the like.

export const siteQueries = {
  all: () => ["sites"] as const,
  list: () =>
    queryOptions({
      queryKey: siteQueries.all(),
      queryFn: ({ signal }) => api.sites(signal),
      // Polls faster while imported feeds wait for their first fetch.
      refetchInterval: (q) => (q.state.data?.some((s) => s.pending) ? 1_500 : 60_000),
    }),
};

export const statsQueries = {
  all: () => ["stats"] as const,
  reads: () =>
    queryOptions({
      queryKey: statsQueries.all(),
      queryFn: ({ signal }) => api.stats(signal),
      staleTime: 0,
    }),
};

export const articleQueries = {
  all: () => ["articles"] as const,
  list: (filter: Filter) =>
    infiniteQueryOptions({
      queryKey: [...articleQueries.all(), filter],
      // `at` says when the page was asked for, which bounds "mark all read".
      queryFn: async ({ pageParam, signal }) => {
        const at = Date.now();
        return { ...(await api.articles(filter, pageParam, signal)), at };
      },
      initialPageParam: "",
      getNextPageParam: (last) => last.nextCursor,
    }),
};

export const articleMutations = {
  /** Marks one article read or unread, updating the lists before the server answers. */
  setRead: () =>
    mutationOptions({
      mutationFn: ({ id, read, opened }: { id: number; read: boolean; opened?: boolean }) =>
        api.setRead(id, read, opened),
      onMutate: async ({ id, read }, { client }) => {
        await client.cancelQueries({ queryKey: articleQueries.all() });
        client.setQueriesData<InfiniteData<Page>>(
          { queryKey: articleQueries.all() },
          (data) =>
            data && {
              ...data,
              pages: data.pages.map((page) => ({
                ...page,
                items: page.items.map((a) => (a.id === id ? { ...a, read } : a)),
              })),
            },
        );
      },
      onError: (_error, _variables, _result, { client }) =>
        client.invalidateQueries({ queryKey: articleQueries.all() }),
      onSettled: (_data, _error, _variables, _result, { client }) =>
        client.invalidateQueries({ queryKey: siteQueries.all() }),
    }),
};

/** Any other change: run it, then reload everything. A `page` action shows its error under the page header. */
export const actionMutation = (scope: "page" | "local") =>
  mutationOptions({
    mutationKey: [scope],
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSettled: (_data, _error, _action, _result, { client }) => client.invalidateQueries(),
  });

/** The error of the latest page action, whichever component ran it, even one since unmounted. */
export const usePageActionError = () =>
  useMutationState({
    filters: { mutationKey: actionMutation("page").mutationKey },
    select: (m) => m.state.error,
  }).at(-1);

const countPending = (sites: Site[]) => sites.filter((s) => s.pending).length;

/** Reloads the articles as imported feeds arrive. Mounted once, by the layout. */
export function useReloadArticlesOnFetch() {
  const client = useQueryClient();
  const pending = useQuery({ ...siteQueries.list(), select: countPending }).data ?? 0;
  const previous = useRef(pending);
  useEffect(() => {
    if (pending < previous.current) void client.invalidateQueries({ queryKey: articleQueries.all() });
    previous.current = pending;
  }, [pending, client]);
}
