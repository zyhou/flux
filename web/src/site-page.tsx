import { useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { ArticlesView } from "./articles-view";
import { siteQueries } from "./queries";
import { TagEditor } from "./tag-editor";

export function SitePage() {
  const { siteId } = useParams({ from: "/site/$siteId" });
  const site = useQuery({ ...siteQueries.list(), select: (sites) => sites.find((s) => s.id === siteId) }).data;
  return (
    <ArticlesView title={site?.title ?? ""} filter={{ siteId }}>
      {site && <TagEditor key={site.id} site={site} />}
    </ArticlesView>
  );
}
