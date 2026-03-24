import { defaultWindowIcon } from "@tauri-apps/api/app";
import { Menu } from "@tauri-apps/api/menu";
import { TrayIcon } from "@tauri-apps/api/tray";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { exit } from "@tauri-apps/plugin-process";
import { useEffect } from "react";
import { Outlet } from "react-router";
import { AppSidebar } from "@/components/app-sidebar";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";

export default function Layout() {
  useEffect(() => {
    let unlisten: (() => void) | undefined;

    const init = async () => {
      const appWindow = getCurrentWindow();

      const tray = await TrayIcon.new({
        icon: (await defaultWindowIcon()) || undefined,
        menu: await Menu.new({
          items: [
            {
              id: "show",
              text: "Show",
              action: () => {
                appWindow.show().then(() => {
                  appWindow.setFocus();
                });
              },
            },
            {
              id: "quit",
              text: "Quit",
              action: () => {
                void exit(0);
              },
            },
          ],
        }),
        action: (event) => {
          if (event.type === "Click" && event.button === "Left") {
            appWindow.show().then(() => {
              appWindow.setFocus();
            });
          }
        },
      });

      unlisten = await appWindow.onCloseRequested(async (event) => {
        event.preventDefault();

        // TODO: レコードを保存する処理を書く

        console.log("Close requested, hiding window instead.");
        await appWindow.hide();
      });
    };

    void init();

    return () => {
      unlisten?.();
    };
  }, []);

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
