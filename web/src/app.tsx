import type { InfiniteData } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { useHotkey } from "@tanstack/react-hotkeys";
import type { ReactNode } from "react";
import { useDeferredValue, useMemo, useRef, useState } from "react";
import type { Filter, Site } from "./api";
import { api } from "./api";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Toggle } from "@/components/ui/toggle";
import { ArticleList } from "./article-list";
import { InactiveSites } from "./inactive-sites";
import { useAction, useSites } from "./queries";
import { toHash, type View } from "./route";
import { Sidebar } from "./sidebar";

const show = (next: View) => {
  window.location.hash = toHash(next);
};

/** `view` comes from the URL; `stats` is given when it asks for them. */
export function App({ view, stats }: { view: View; stats?: ReactNode }) {
  const listing = view.kind !== "inactive" && view.kind !== "stats";
  const [search, setSearch] = useState("");
  const [unread, setUnread] = useState(false);
  const [deleted, setDeleted] = useState<Site[]>([]);
  const [confirming, setConfirming] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const q = useDeferredValue(search.trim());
  const sites = useSites();
  const action = useAction();
  const client = useQueryClient();
  const list = useMemo(() => sites.data ?? [], [sites.data]);
  const site = view.kind === "site" ? list.find((s) => s.id === view.id) : undefined;
  const inactive = list.filter((s) => s.inactive);

  const filter = useMemo<Filter>(
    () => ({
      siteId: view.kind === "site" ? view.id : undefined,
      tag: view.kind === "tag" ? view.tag : undefined,
      q: q || undefined,
      unread: unread || undefined,
    }),
    [view, q, unread],
  );

  const remove = (targets: Site[]) => {
    action.mutate(async () => {
      await Promise.all(targets.map((s) => api.remove(s.id)));
      setDeleted(targets);
      if (view.kind === "site" && targets.some((s) => s.id === view.id)) show({ kind: "all" });
    });
  };

  const undo = () => {
    action.mutate(async () => {
      await Promise.all(deleted.map((s) => api.restore(s.id)));
      setDeleted([]);
    });
  };

  const markAll = () => setConfirming(true);
  const hotkeys = { enabled: !confirming };

  useHotkey("/", () => searchRef.current?.focus(), hotkeys);
  useHotkey("U", () => setUnread((v) => !v), { enabled: !confirming && view.kind !== "stats" });
  useHotkey("Shift+A", markAll, { enabled: !confirming && listing });

  const titles = {
    all: "All articles",
    inactive: "Inactive sites",
    stats: "Articles read",
    site: site?.title ?? "",
    tag: view.kind === "tag" ? view.tag : "",
  };

  const error = sites.error ?? action.error;

  return (
    <div className="grid h-dvh grid-cols-[216px_minmax(0,1fr)] max-md:grid-cols-1 max-md:grid-rows-[45dvh_minmax(0,1fr)]">
      <Sidebar
        sites={list}
        seenAt={sites.dataUpdatedAt}
        loaded={sites.data !== undefined}
        view={view}
        onView={show}
        onRemove={(s) => remove([s])}
      />
      <main className="flex min-h-0 min-w-0 flex-col">
        <header className="mx-auto flex w-full max-w-[1100px] flex-wrap items-center gap-2 border-b px-3 pt-4 pb-3">
          <h1 className="flex-1 truncate text-xl font-semibold tracking-tight max-md:basis-full">
            {titles[view.kind]}
          </h1>
          {listing && (
            <>
              <Input
                ref={searchRef}
                type="search"
                className="h-8 w-52 text-[13px]"
                aria-label="Search articles"
                placeholder="Search ( / )"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <Toggle
                variant="outline"
                className="aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                title="U"
                pressed={unread}
                onPressedChange={setUnread}
              >
                Unread
              </Toggle>
              <Button variant="outline" title="Shift+A" onClick={markAll}>
                Mark all read
              </Button>
            </>
          )}
        </header>
        {error && (
          <p className="px-8 py-2 text-destructive" role="alert">
            {error.message}
          </p>
        )}
        {site && (
          <TagEditor
            key={site.id}
            site={site}
            tags={[...new Set(list.flatMap((s) => s.tags))].sort((a, b) => a.localeCompare(b, "en-GB"))}
            onSave={(tags) => action.mutate(() => api.setTags(site.id, tags))}
          />
        )}
        {stats ? (
          stats
        ) : view.kind === "inactive" ? (
          <InactiveSites sites={inactive} onRetry={(s) => action.mutate(() => api.refresh(s.id))} onRemove={remove} />
        ) : (
          <ArticleList key={JSON.stringify(filter)} filter={filter} hotkeys={!confirming} />
        )}
        {deleted.length > 0 && (
          <output className="mt-auto flex items-center justify-between bg-primary px-8 py-2.5 text-primary-foreground">
            <span>{deleted.length === 1 ? `${deleted[0]?.title} deleted` : `${deleted.length} sites deleted`}</span>
            <Button variant="secondary" className="rounded-full" onClick={undo}>
              Undo
            </Button>
          </output>
        )}
      </main>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark all as read?</AlertDialogTitle>
            <AlertDialogDescription>All articles in this view will be marked as read.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirming(false);
                const loaded = client.getQueryData<InfiniteData<{ at: number }>>(["articles", filter]);
                action.mutate(() => api.markAllRead(filter, loaded?.pages[0]?.at ?? Date.now()));
              }}
            >
              Mark as read
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function TagEditor({ site, tags, onSave }: { site: Site; tags: string[]; onSave: (tags: string[]) => void }) {
  const [query, setQuery] = useState("");
  // Stored tags are lower case: compare the same way, so that no near-duplicate is offered.
  const typed = query.trim().toLowerCase();
  const others = tags.filter((t) => !site.tags.includes(t));
  const creating = typed !== "" && !tags.includes(typed) ? typed : undefined;

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-wrap items-center gap-2 border-b px-3 py-2.5">
      {site.tags.map((tag) => (
        <Badge
          key={tag}
          variant="outline"
          render={
            <button
              type="button"
              aria-label={`Remove tag ${tag}`}
              onClick={() => onSave(site.tags.filter((t) => t !== tag))}
            />
          }
        >
          {tag} ×
        </Badge>
      ))}
      <Combobox
        items={creating ? [...others, creating] : others}
        value={null}
        inputValue={query}
        onInputValueChange={setQuery}
        onValueChange={(tag: string | null) => {
          if (!tag) return;
          onSave([...site.tags, tag]);
          setQuery("");
        }}
        autoHighlight
      >
        <ComboboxInput className="w-56" aria-label="Add a tag" placeholder="Add a tag" />
        <ComboboxContent>
          <ComboboxEmpty>No other tag. Type to create one.</ComboboxEmpty>
          <ComboboxList>
            {(tag: string) => (
              <ComboboxItem key={tag} value={tag}>
                {tag === creating ? `Create “${tag}”` : tag}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}
