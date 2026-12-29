import { useHotkeys } from "@tanstack/react-hotkeys";
import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { age } from "./age";
import type { Article, Filter } from "./api";
import { exactDate } from "./exact-date";
import { articleMutations, articleQueries } from "./queries";
import { TagBadges } from "./tag-badges";

const ROW = 36;

type Props = { filter: Filter; hotkeys: boolean };

export function ArticleList({ filter, hotkeys }: Props) {
  const query = useInfiniteQuery(articleQueries.list(filter));
  const setRead = useMutation(articleMutations.setRead());
  const [selected, setSelected] = useState(-1);
  const scroller = useRef<HTMLDivElement>(null);
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  // oxlint-disable-next-line react/incompatible-library -- React Compiler is not used here
  const virtual = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW,
    overscan: 10,
  });
  const rows = virtual.getVirtualItems();
  const lastIndex = rows.at(-1)?.index ?? 0;
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;

  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && lastIndex >= items.length - 10) void fetchNextPage();
  }, [lastIndex, items.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const move = (step: number) => {
    const next = Math.min(Math.max(selected + step, 0), items.length - 1);
    setSelected(next);
    virtual.scrollToIndex(next);
  };
  // Sent even for an article already grayed: one dismissed earlier only counts in the stats once opened.
  const markOpened = (a: Article) => setRead.mutate({ id: a.id, read: true, opened: true });
  const current = items[selected];

  useHotkeys(
    [
      { hotkey: "J", callback: () => move(1) },
      { hotkey: "K", callback: () => move(-1) },
      // Once per press: holding the key would flip the article back and forth, or open tabs.
      {
        hotkey: "M",
        callback: () => current && setRead.mutate({ id: current.id, read: !current.read }),
        options: { requireReset: true },
      },
      {
        hotkey: "O",
        callback: () => {
          if (!current) return;
          window.open(current.url, "_blank", "noopener,noreferrer");
          markOpened(current);
        },
        options: { requireReset: true },
      },
    ],
    { enabled: hotkeys },
  );

  const empty = "p-10 text-center text-muted-foreground";
  if (query.isPending) return <p className={empty}>Loading…</p>;
  if (query.error) return <p className={cn(empty, "text-destructive")}>{query.error.message}</p>;
  if (items.length === 0) return <p className={empty}>No articles. Add a site or change the filter.</p>;

  return (
    <div className="flex-1 overflow-auto" ref={scroller}>
      <div className="relative mx-auto max-w-[1100px]" style={{ height: virtual.getTotalSize() }}>
        {rows.map((row) => {
          const a = items[row.index];
          if (!a) return null;
          return (
            <article
              key={a.id}
              data-selected={row.index === selected || undefined}
              data-read={a.read || undefined}
              className="group absolute top-0 left-0 w-full"
              style={{ height: ROW, transform: `translateY(${row.start}px)` }}
            >
              <a
                className="grid h-full grid-cols-[130px_minmax(0,1fr)_auto_40px] items-center gap-4 border-b border-border/70 px-3 text-[13.5px] hover:bg-muted/60 group-data-selected:bg-muted max-md:grid-cols-[minmax(0,1fr)_40px] max-md:gap-2"
                href={a.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => markOpened(a)}
                // Middle click only: a right click also fires auxclick.
                onAuxClick={(e) => e.button === 1 && markOpened(a)}
              >
                <span className="truncate text-[13px] text-muted-foreground max-md:hidden">{a.siteTitle}</span>
                <span className="overflow-hidden whitespace-nowrap">
                  {a.read && <span className="sr-only">Read: </span>}
                  <strong className="mr-2.5 font-semibold group-data-read:font-normal group-data-read:text-muted-foreground">
                    {a.title}
                  </strong>
                  <span className="text-muted-foreground/80">{a.excerpt}</span>
                </span>
                <TagBadges tags={a.tags} className="max-md:hidden" />
                <time
                  className="text-right text-xs text-muted-foreground tabular-nums"
                  dateTime={a.listedAt}
                  title={`Published ${exactDate(a.publishedAt)}`}
                >
                  {age(a.listedAt)}
                </time>
              </a>
            </article>
          );
        })}
      </div>
    </div>
  );
}
