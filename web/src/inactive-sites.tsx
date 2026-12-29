import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { api, type Site } from "./api";
import { exactDate } from "./exact-date";
import { PageHeader } from "./page-header";
import { actionMutation, siteQueries } from "./queries";
import { useRemoveSites } from "./remove-sites";
import { TagBadges } from "./tag-badges";

const lastArticle = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });

/** Broken feeds first, grouped by error; then silent ones, the most recently active first. */
export function InactivePage() {
  const all = useQuery(siteQueries.list());
  const action = useMutation(actionMutation("page"));
  const onRemove = useRemoveSites();
  const onRetry = (site: Site) => action.mutate(() => api.refresh(site.id));
  const sites = (all.data ?? []).filter((s) => s.inactive);
  const broken = sites
    .filter((s) => s.lastError)
    .sort((a, b) => a.lastError.localeCompare(b.lastError, "en-US") || a.title.localeCompare(b.title, "en-US"));
  const silent = sites
    .filter((s) => !s.lastError)
    .sort((a, b) => (b.lastItemAt ?? "").localeCompare(a.lastItemAt ?? ""));
  const groups = [
    { title: "Failing", sites: broken },
    { title: "No article for over a year", sites: silent },
  ];

  return (
    <>
      <PageHeader title="Inactive sites" />
      <div className="flex-1 overflow-auto">
        {groups.map(
          (group) =>
            group.sites.length > 0 && (
              <section key={group.title} aria-label={group.title}>
                <header className="sticky top-0 flex items-center justify-between gap-3 border-b bg-muted px-8 py-1.5 max-md:px-4">
                  <h2 className="text-xs font-semibold">
                    {group.title} <span className="font-normal text-muted-foreground">{group.sites.length}</span>
                  </h2>
                  <Button
                    variant="destructive"
                    size="sm"
                    className="rounded-full"
                    onClick={() => onRemove(group.sites)}
                  >
                    Delete these {group.sites.length}
                  </Button>
                </header>
                <ul>
                  {group.sites.map((s) => (
                    <li
                      key={s.id}
                      className="grid grid-cols-[220px_minmax(0,1fr)_auto_auto_auto] items-center gap-3 border-b px-8 py-1.5 max-md:grid-cols-[1fr_auto_auto] max-md:px-4"
                    >
                      <strong className="truncate font-medium">{s.title}</strong>
                      <span
                        className={s.lastError ? "text-destructive" : "text-muted-foreground"}
                        title={s.lastItemAt ? `Last article: ${exactDate(s.lastItemAt)}` : undefined}
                      >
                        {s.lastError ||
                          (s.lastItemAt ? `Last article: ${lastArticle.format(new Date(s.lastItemAt))}` : "")}
                      </span>
                      <TagBadges tags={s.tags} className="max-md:hidden" />
                      <Button variant="outline" size="sm" className="rounded-full" onClick={() => onRetry(s)}>
                        Retry
                      </Button>
                      <Button variant="outline" size="sm" className="rounded-full" onClick={() => onRemove([s])}>
                        Delete
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ),
        )}
      </div>
    </>
  );
}
