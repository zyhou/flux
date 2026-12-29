import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { siteQueries, usePageActionError } from "./queries";

/** The title of a page, its controls, and whatever went wrong. */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  const sites = useQuery(siteQueries.list());
  const actionError = usePageActionError();
  const error = sites.error ?? actionError;
  return (
    <>
      <header className="mx-auto flex w-full max-w-[1100px] flex-wrap items-center gap-2 border-b px-3 pt-4 pb-3">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 max-md:basis-full">
          <SidebarTrigger className="md:hidden" />
          <h1 className="truncate text-xl font-semibold tracking-tight">{title}</h1>
        </div>
        {children}
      </header>
      {error && (
        <p className="px-8 py-2 text-destructive" role="alert">
          {error.message}
        </p>
      )}
    </>
  );
}
