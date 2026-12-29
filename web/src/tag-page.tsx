import { useParams } from "@tanstack/react-router";
import { ArticlesView } from "./articles-view";

export function TagPage() {
  const { tag } = useParams({ from: "/tag/$tag" });
  return <ArticlesView title={tag} filter={{ tag }} />;
}
