import {
  ChartColumnIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  DownloadIcon,
  EllipsisIcon,
  InboxIcon,
  PlusIcon,
  SearchIcon,
  UploadIcon,
} from "lucide-react";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { Site } from "./api";
import { api } from "./api";
import { LastRefresh } from "./last-refresh";
import type { View } from "./route";
import { useAction } from "./queries";
import { SiteMark } from "./site-mark";

const ITEM =
  "h-[26px] w-full min-w-0 justify-start gap-1.5 rounded-md px-1.5 text-xs [&_svg:not([class*='size-'])]:size-3.5 font-normal text-foreground/80 hover:bg-foreground/5 aria-[current=true]:bg-foreground/[0.07] aria-[current=true]:font-medium aria-[current=true]:text-foreground aria-expanded:bg-transparent aria-[current=true]:aria-expanded:bg-foreground/[0.07]";
const FOOT =
  "flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-foreground/5 hover:text-foreground";

type Props = {
  sites: Site[];
  view: View;
  onView: (view: View) => void;
  onRemove: (site: Site) => void;
  seenAt: number;
  loaded: boolean;
};

export function Sidebar({ sites, view, onView, onRemove, seenAt, loaded }: Props) {
  const [needle, setNeedle] = useState("");
  const [openTag, setOpenTag] = useState(view.kind === "tag" ? view.tag : "");
  const [adding, setAdding] = useState(false);
  const action = useAction();
  const active = sites.filter((s) => !s.inactive);
  const total = (list: Site[]) => list.reduce((n, s) => n + s.unread, 0);
  const tags = [...new Set(active.flatMap((s) => s.tags))].sort((a, b) => a.localeCompare(b, "en-GB"));
  const groups = [
    ...tags.map((tag) => ({ tag, sites: active.filter((s) => s.tags.includes(tag)) })),
    { tag: "", sites: active.filter((s) => s.tags.length === 0) },
  ];
  const found = needle.trim().toLowerCase();

  const count = (n: number) => (
    <span className="ml-auto pl-1 text-[11px] text-muted-foreground tabular-nums">{n || ""}</span>
  );

  const row = (site: Site, group: string) => (
    <div key={`${group}:${site.id}`} className="group/site relative">
      <Button
        variant="ghost"
        className={cn(ITEM, "pr-1.5", !site.unread && "text-muted-foreground")}
        aria-current={view.kind === "site" && view.id === site.id}
        onClick={() => onView({ kind: "site", id: site.id })}
      >
        <SiteMark site={site} />
        <span className="truncate">{site.title}</span>
        <span className="ml-auto w-6 shrink-0 text-right text-[11px] text-muted-foreground tabular-nums group-hover/site:invisible pointer-coarse:mr-7">
          {site.unread || ""}
        </span>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-xs" />}
          className="absolute top-px right-0.5 opacity-0 group-hover/site:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100"
          aria-label={`Actions for ${site.title}`}
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onClick={() => action.mutate(() => api.markAllRead({ siteId: site.id }, seenAt))}>
            Mark as read
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => onRemove(site)}>
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  return (
    <nav aria-label="Sites" className="flex min-h-0 flex-col border-r bg-sidebar">
      <div className="flex items-center justify-between px-3 pt-2 pb-1">
        <span className="text-sm font-semibold tracking-tight">Flux</span>
        <Button
          variant="outline"
          size="icon-xs"
          className="bg-background"
          aria-label="Add a site"
          aria-expanded={adding}
          onClick={() => setAdding(!adding)}
        >
          <PlusIcon />
        </Button>
      </div>
      {adding && (
        <form
          className="flex gap-1 px-1.5 pb-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            const url = String(new FormData(e.currentTarget).get("url") ?? "").trim();
            if (url) action.mutate(() => api.addSite(url, []).then(() => setAdding(false)));
          }}
        >
          <Input
            name="url"
            type="url"
            required
            // The field appears on request, so focus belongs in it.
            // oxlint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            className="h-7 bg-background text-xs"
            aria-label="Site or feed address"
            placeholder="https://…"
          />
          <Button type="submit" size="sm" disabled={action.isPending}>
            Add
          </Button>
        </form>
      )}
      <div className="space-y-px px-1.5">
        <Button
          variant="ghost"
          className={ITEM}
          aria-current={view.kind === "all"}
          onClick={() => onView({ kind: "all" })}
        >
          <InboxIcon />
          All articles
          {count(total(sites))}
        </Button>
        <Button
          variant="ghost"
          className={ITEM}
          aria-current={view.kind === "inactive"}
          onClick={() => onView({ kind: "inactive" })}
        >
          <CircleAlertIcon />
          Inactive sites
          {count(sites.length - active.length)}
        </Button>
        <a
          className={cn(buttonVariants({ variant: "ghost" }), ITEM)}
          href="#/stats"
          aria-current={view.kind === "stats"}
        >
          <ChartColumnIcon />
          Stats
        </a>
      </div>
      <div className="relative mx-1.5 mt-2 mb-1">
        <SearchIcon className="absolute top-1.5 left-2 size-3.5 text-muted-foreground" />
        <Input
          type="search"
          className="h-[26px] bg-background pl-7 text-xs md:text-xs"
          aria-label="Search sites"
          placeholder={sites.length > 1 ? `Search ${sites.length} sites` : "Search sites"}
          value={needle}
          onChange={(e) => setNeedle(e.target.value)}
        />
      </div>
      <div className="min-h-20 flex-1 space-y-px overflow-auto px-1.5 pb-1.5">
        {found
          ? sites.filter((s) => s.title.toLowerCase().includes(found)).map((s) => row(s, "search"))
          : groups.map((g) =>
              g.tag ? (
                <div key={g.tag}>
                  <Button
                    variant="ghost"
                    className={cn(ITEM, "font-medium text-foreground")}
                    aria-expanded={openTag === g.tag}
                    aria-current={view.kind === "tag" && view.tag === g.tag}
                    onClick={() => {
                      setOpenTag(openTag === g.tag ? "" : g.tag);
                      onView({ kind: "tag", tag: g.tag });
                    }}
                  >
                    <ChevronRightIcon className={cn("transition-transform", openTag === g.tag && "rotate-90")} />
                    <span className="truncate">{g.tag}</span>
                    {count(total(g.sites))}
                  </Button>
                  {openTag === g.tag && (
                    <div className="ml-3 space-y-px border-l pl-1">{g.sites.map((s) => row(s, g.tag))}</div>
                  )}
                </div>
              ) : (
                g.sites.map((s) => row(s, ""))
              ),
            )}
      </div>
      {action.error && (
        <p className="px-4 pb-2 text-xs text-destructive" role="alert">
          {action.error.message}
        </p>
      )}
      {loaded && <LastRefresh sites={sites} />}
      <div className="flex justify-between border-t px-1.5 py-1 text-[11px] text-muted-foreground">
        <label className={cn(FOOT, "focus-within:ring-3 focus-within:ring-ring/50")}>
          <UploadIcon className="size-3" />
          Import OPML
          <input
            type="file"
            className="sr-only"
            accept=".opml,.xml"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) action.mutate(() => api.importOpml(file));
              e.target.value = "";
            }}
          />
        </label>
        <a className={FOOT} href="/api/opml" download="flux.opml">
          <DownloadIcon className="size-3" />
          Export
        </a>
      </div>
    </nav>
  );
}
