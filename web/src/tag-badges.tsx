import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** The first two tags of a line; the others are counted and named on hover. */
export function TagBadges({ tags, className }: { tags: string[]; className?: string }) {
  return (
    <span className={cn("flex justify-end gap-1", className)} title={tags.join(", ")}>
      {tags.slice(0, 2).map((tag) => (
        <Badge key={tag} variant="outline" className="h-4.5 px-1.5 text-[11px] font-normal text-muted-foreground">
          {tag}
        </Badge>
      ))}
      {tags.length > 2 && <span className="text-[11px] text-muted-foreground">+{tags.length - 2}</span>}
    </span>
  );
}
