import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { api, type Site } from "./api";
import { actionMutation, siteQueries } from "./queries";

const allTags = (sites: Site[]) =>
  [...new Set(sites.flatMap((s) => s.tags))].sort((a, b) => a.localeCompare(b, "en-US"));

export function TagEditor({ site }: { site: Site }) {
  const [query, setQuery] = useState("");
  const action = useMutation(actionMutation("page"));
  const tags = useQuery({ ...siteQueries.list(), select: allTags }).data ?? [];
  const onSave = (next: string[]) => action.mutate(() => api.setTags(site.id, next));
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
