import { Outlet } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { useReloadArticlesOnFetch } from "./queries";
import { Sidebar } from "./sidebar";

export function Layout() {
  useReloadArticlesOnFetch();
  return (
    <SidebarProvider className="h-dvh min-h-0" style={{ "--sidebar-width": "216px" } as CSSProperties}>
      <Sidebar />
      <SidebarInset className="min-h-0 min-w-0">
        <Outlet />
      </SidebarInset>
      <Toaster theme="light" />
    </SidebarProvider>
  );
}
