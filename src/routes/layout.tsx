import { Outlet } from "react-router";
import { AppSidebar } from "@/components/app-sidebar";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";

export default function Layout() {
  return (
    <SidebarProvider defaultOpen={false}>
      <AppSidebar />
      <SidebarInset>
        <div className="m-4">
          <SidebarTrigger />
        </div>
        <section className="p-4 md:p-6">
          <Outlet />
        </section>
      </SidebarInset>
    </SidebarProvider>
  );
}
