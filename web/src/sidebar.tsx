import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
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
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Sidebar as SidebarShell,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInput,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  useSidebar,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import type { Site } from "./api";
import { api } from "./api";
import { LastRefresh } from "./last-refresh";
import { actionMutation, siteQueries } from "./queries";
import { useRemoveSites } from "./remove-sites";
import { SiteMark } from "./site-mark";

// The compact look: 26px rows of 12px text.
const ITEM =
  "h-[26px]! gap-1.5 px-1.5 py-0 text-xs text-foreground/80 hover:bg-foreground/5 data-active:bg-foreground/[0.07] data-active:text-foreground [&_svg]:size-3.5";
const COUNT =
  "top-[3px]! right-1.5 min-w-0 px-0 text-[11px] font-normal text-muted-foreground peer-data-active/menu-button:text-muted-foreground";
const FOOT =
  "flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-foreground/5 hover:text-foreground";

// The router adds aria-current="page" to the current link; `data-active` styles it.
const CURRENT = {
  activeProps: { "data-active": true },
  activeOptions: { exact: true, includeSearch: false },
} as const;

export function Sidebar() {
  const query = useQuery(siteQueries.list());
  const sites = query.data ?? [];
  const seenAt = query.dataUpdatedAt;
  const onRemove = useRemoveSites();
  const { tag: currentTag } = useParams({ strict: false });
  const [needle, setNeedle] = useState("");
  const [openTag, setOpenTag] = useState(currentTag ?? "");
  const [adding, setAdding] = useState(false);
  const action = useMutation(actionMutation("local"));
  const { setOpenMobile } = useSidebar();
  // On a phone the sidebar covers the page: leave it once a page is chosen.
  const leave = () => setOpenMobile(false);
  const active = sites.filter((s) => !s.inactive);
  const total = (list: Site[]) => list.reduce((n, s) => n + s.unread, 0);
  const tags = [...new Set(active.flatMap((s) => s.tags))].sort((a, b) => a.localeCompare(b, "en-US"));
  const groups = [
    ...tags.map((tag) => ({ tag, sites: active.filter((s) => s.tags.includes(tag)) })),
    { tag: "", sites: active.filter((s) => s.tags.length === 0) },
  ];
  const found = needle.trim().toLowerCase();

  const count = (n: number) => n > 0 && <SidebarMenuBadge className={COUNT}>{n}</SidebarMenuBadge>;

  const entry = (to: "/" | "/inactive" | "/stats", icon: ReactNode, label: string, n: number) => (
    <SidebarMenuItem>
      <SidebarMenuButton size="sm" className={ITEM} render={<Link to={to} {...CURRENT} onClick={leave} />}>
        {icon}
        <span>{label}</span>
      </SidebarMenuButton>
      {count(n)}
    </SidebarMenuItem>
  );

  const row = (site: Site, group: string) => (
    <SidebarMenuItem key={`${group}:${site.id}`}>
      <SidebarMenuButton
        size="sm"
        className={cn(ITEM, "max-md:pr-14! pointer-coarse:pr-14!", !site.unread && "text-muted-foreground")}
        render={<Link to="/site/$siteId" params={{ siteId: site.id }} {...CURRENT} onClick={leave} />}
      >
        <SiteMark site={site} />
        <span className="truncate">{site.title}</span>
      </SidebarMenuButton>
      {site.unread > 0 && (
        <SidebarMenuBadge
          className={cn(
            COUNT,
            // The count gives its place to "…", or moves aside where "…" always shows.
            "group-focus-within/menu-item:invisible group-hover/menu-item:invisible group-has-aria-expanded/menu-item:invisible",
            "max-md:visible! max-md:right-8 pointer-coarse:visible! pointer-coarse:right-8",
          )}
        >
          {site.unread}
        </SidebarMenuBadge>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<SidebarMenuAction showOnHover />}
          className="top-[3px]! pointer-coarse:opacity-100"
          aria-label={`Actions for ${site.title}`}
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onClick={() => action.mutate(() => api.markAllRead({ siteId: site.id }, seenAt))}>
            Mark as read
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              // The undo toast has to be reachable.
              setOpenMobile(false);
              onRemove([site]);
            }}
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  );

  return (
    <SidebarShell>
      <nav aria-label="Sites" className="flex min-h-0 flex-1 flex-col">
        <SidebarHeader className="gap-0 p-0">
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
                const value = new FormData(e.currentTarget).get("url");
                const url = typeof value === "string" ? value.trim() : "";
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
          <SidebarMenu className="gap-px px-1.5">
            {entry("/", <InboxIcon />, "All articles", total(sites))}
            {entry("/inactive", <CircleAlertIcon />, "Inactive sites", sites.length - active.length)}
            {entry("/stats", <ChartColumnIcon />, "Stats", 0)}
          </SidebarMenu>
          <div className="relative mx-1.5 mt-2 mb-1">
            <SearchIcon className="absolute top-1.5 left-2 size-3.5 text-muted-foreground" />
            <SidebarInput
              type="search"
              className="h-[26px] pl-7 text-xs md:text-xs"
              aria-label="Search sites"
              placeholder={sites.length > 1 ? `Search ${sites.length} sites` : "Search sites"}
              value={needle}
              onChange={(e) => setNeedle(e.target.value)}
            />
          </div>
        </SidebarHeader>
        <SidebarContent className="min-h-20 px-1.5 pb-1.5">
          <SidebarMenu className="gap-px">
            {found
              ? sites.filter((s) => s.title.toLowerCase().includes(found)).map((s) => row(s, "search"))
              : groups.map((g) =>
                  g.tag ? (
                    // Not a SidebarMenuItem: hovering it would reveal the "…" of every site inside.
                    <Collapsible key={g.tag} render={<li className="relative" />} open={openTag === g.tag}>
                      {/* A link, not a CollapsibleTrigger: it must stay a link to the articles of the tag. */}
                      <SidebarMenuButton
                        size="sm"
                        className={cn(ITEM, "font-medium text-foreground")}
                        aria-expanded={openTag === g.tag}
                        // The sidebar stays open on a phone, to choose among the sites of the tag.
                        render={<Link to="/tag/$tag" params={{ tag: g.tag }} {...CURRENT} />}
                        onClick={() => setOpenTag(openTag === g.tag ? "" : g.tag)}
                      >
                        <ChevronRightIcon className={cn("transition-transform", openTag === g.tag && "rotate-90")} />
                        <span className="truncate">{g.tag}</span>
                      </SidebarMenuButton>
                      {count(total(g.sites))}
                      <CollapsibleContent>
                        <SidebarMenuSub className="mr-0 ml-3 translate-x-0 gap-px py-0 pr-0 pl-1">
                          {g.sites.map((s) => row(s, g.tag))}
                        </SidebarMenuSub>
                      </CollapsibleContent>
                    </Collapsible>
                  ) : (
                    g.sites.map((s) => row(s, ""))
                  ),
                )}
          </SidebarMenu>
        </SidebarContent>
        <SidebarFooter className="gap-0 p-0">
          {action.error && (
            <p className="px-4 pb-2 text-xs text-destructive" role="alert">
              {action.error.message}
            </p>
          )}
          {query.data && <LastRefresh sites={sites} />}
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
        </SidebarFooter>
      </nav>
    </SidebarShell>
  );
}
