import type { InfiniteData } from "@tanstack/react-query";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import type { Filter, Page } from "./api";
import { api } from "./api";

/** Polls faster while imported feeds wait for their first fetch, and reloads the articles as they arrive. */
export function useSites() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["sites"],
    queryFn: api.sites,
    refetchInterval: (q) => (q.state.data?.some((s) => s.pending) ? 1_500 : 60_000),
  });
  const pending = query.data?.filter((s) => s.pending).length ?? 0;
  const previous = useRef(pending);
  useEffect(() => {
    if (pending < previous.current) void client.invalidateQueries({ queryKey: ["articles"] });
    previous.current = pending;
  }, [pending, client]);
  return query;
}

export const useStats = () => useQuery({ queryKey: ["stats"], queryFn: api.stats, staleTime: 0 });

export const useArticles = (filter: Filter) =>
  useInfiniteQuery({
    queryKey: ["articles", filter],
    // `at` says when the page was asked for, which bounds "mark all read".
    queryFn: async ({ pageParam }) => {
      const at = Date.now();
      return { ...(await api.articles(filter, pageParam)), at };
    },
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor,
  });

/** Marks one article read or unread, updating the lists before the server answers. */
export function useSetRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, read, opened }: { id: number; read: boolean; opened?: boolean }) =>
      api.setRead(id, read, opened),
    onMutate: async ({ id, read }) => {
      await client.cancelQueries({ queryKey: ["articles"] });
      client.setQueriesData<InfiniteData<Page>>(
        { queryKey: ["articles"] },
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
    onError: () => client.invalidateQueries({ queryKey: ["articles"] }),
    onSettled: () => client.invalidateQueries({ queryKey: ["sites"] }),
  });
}

/** Any other change: run it, then reload both lists. */
export function useAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSettled: () => client.invalidateQueries(),
  });
}
