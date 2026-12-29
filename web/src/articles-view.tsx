import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useDeferredValue, useMemo, useRef, useState, type ReactNode } from "react";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Toggle } from "@/components/ui/toggle";
import { api } from "./api";
import { ArticleList } from "./article-list";
import { PageHeader } from "./page-header";
import { actionMutation, articleQueries } from "./queries";
import { toFilter, type Search } from "./search";

type Props = { title: string; filter: { siteId?: number; tag?: string }; children?: ReactNode };

/** The articles of a page, with the search and "Unread" filters kept in the address. */
export function ArticlesView({ title, filter: base, children }: Props) {
  const params = useSearch({ strict: false });
  const navigate = useNavigate();
  const unread = params.unread ?? false;
  // The address updates after the keystroke: the field shows the typed text until it has caught up.
  const [draft, setDraft] = useState<string | null>(null);
  const search = draft ?? params.q ?? "";
  const filterBy = (change: Search) => navigate({ to: ".", search: (prev) => ({ ...prev, ...change }), replace: true });
  const setSearch = (text: string) => {
    setDraft(text);
    void filterBy({ q: text || undefined }).then(() => setDraft((latest) => (latest === text ? null : latest)));
  };
  const setUnread = (on: boolean) => void filterBy({ unread: on || undefined });

  const [confirming, setConfirming] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const action = useMutation(actionMutation("page"));
  const client = useQueryClient();
  const q = useDeferredValue(search);
  const filter = useMemo(
    () => toFilter(base, { q, unread: unread || undefined }),
    // The page builds `base` anew on each render.
    [base.siteId, base.tag, q, unread], // oxlint-disable-line react-hooks/exhaustive-deps
  );

  const enabled = !confirming;
  useHotkey("/", () => searchRef.current?.focus(), { enabled });
  useHotkey("U", () => setUnread(!unread), { enabled, requireReset: true });
  useHotkey("Shift+A", () => setConfirming(true), { enabled, requireReset: true });

  return (
    <>
      <PageHeader title={title}>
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
        <Button variant="outline" title="Shift+A" onClick={() => setConfirming(true)}>
          Mark all read
        </Button>
      </PageHeader>
      {children}
      <ArticleList key={JSON.stringify(filter)} filter={filter} hotkeys={enabled} />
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
                const loaded = client.getQueryData(articleQueries.list(filter).queryKey);
                action.mutate(() => api.markAllRead(filter, loaded?.pages[0]?.at ?? Date.now()));
              }}
            >
              Mark as read
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
