import { KeyboardIcon } from "@phosphor-icons/react";
import { helpStore } from "@/shortcuts/store";
import { Button } from "@/components/ui/button";
import { ShortcutHint, ShortcutTooltip } from "@/shortcuts/Keys";
import { useAuth } from "@/auth/AuthProvider";
import { SearchButton } from "@/command-palette/SearchButton";
import { useDueCount } from "@/notes/notes-list/useDueNotes";
import { PinnedSidebarSection } from "@/notes/PinnedSidebarSection";
import { ProjectsSidebarSection } from "@/notes/projects/ProjectsSidebarSection";
import ThemeToggle from "@/theme/ThemeToggle";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  DownloadSimpleIcon,
  GearIcon,
  NotebookIcon,
  RepeatIcon,
  SignOutIcon,
  ChartBarIcon,
  SparkleIcon,
  TrashIcon,
  TreeStructureIcon,
  UploadSimpleIcon,
} from "@phosphor-icons/react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from "./ui/sidebar";
import { SyncIndicator } from "@/sync/SyncIndicator";
import { useAiEnabled } from "@/discussion/aiConfig";

const DESKTOP_DOWNLOAD_URL = "https://github.com/saisandeepvaddi/notes-again/releases/latest";

const NAV_ITEMS = [
  { to: "/notes", label: "All Notes", icon: NotebookIcon, shortcut: "go.notes" },
  { to: "/review", label: "Review", icon: RepeatIcon, shortcut: "go.review" },
  { to: "/stats", label: "Statistics", icon: ChartBarIcon, shortcut: null },
  { to: "/chat", label: "AI chat", icon: SparkleIcon, shortcut: "go.chat" },
] as const;

const LIBRARY_ITEMS = [
  { to: "/import", label: "Import", icon: UploadSimpleIcon, shortcut: null },
  { to: "/organize", label: "Organize", icon: TreeStructureIcon, shortcut: "go.organize" },
  { to: "/trash", label: "Trash", icon: TrashIcon, shortcut: "go.trash" },
  { to: "/settings", label: "Settings", icon: GearIcon, shortcut: "go.settings" },
] as const;

const HINT_CLASS =
  "ml-auto opacity-0 group-focus-within/menu-item:opacity-100 group-hover/menu-item:opacity-100";

function SignOutButton() {
  const { status, firebaseUser, signOutUser } = useAuth();
  const label =
    status?.mode === "firebase"
      ? firebaseUser?.email
      : status?.mode === "local" && status.authenticated
        ? status.username
        : (status?.mode === "proxy" || status?.mode === "cloudflare-access") && status.logout_url
          ? status.username
          : null;
  if (!label) {
    return null;
  }
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          tooltip={label}
          onClick={() => {
            void signOutUser();
          }}
        >
          <SignOutIcon />
          <span>Sign out</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function DesktopAppLink() {
  const { status } = useAuth();
  if (!status || status.mode === "desktop") {
    return null;
  }
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          tooltip="Get the desktop app"
          render={<a href={DESKTOP_DOWNLOAD_URL} target="_blank" rel="noreferrer" />}
        >
          <DownloadSimpleIcon />
          <span>Get the desktop app</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function AppSidebar() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const aiEnabled = useAiEnabled();
  const { data: dueCount = 0 } = useDueCount();
  return (
    <Sidebar>
      <SidebarHeader
        data-window-drag
        className="flex-row items-center gap-2 px-4 pt-4 pb-2 text-sm font-semibold"
      >
        <div className="titlebar-hide flex items-center gap-2">
          <img src="/favicon.svg" alt="" className="size-5" />
          Notes Again
        </div>
        <SearchButton variant="icon" className="titlebar-only ml-auto" />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem className="titlebar-hide">
                <SearchButton variant="sidebar" />
              </SidebarMenuItem>
              {NAV_ITEMS.filter((item) => item.to !== "/chat" || aiEnabled).map((item) => {
                const isActive = pathname.startsWith(item.to);
                return (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton isActive={isActive} render={<Link to={item.to} />}>
                      <item.icon />
                      <span>{item.label}</span>
                      {item.shortcut && !(item.to === "/review" && dueCount > 0) && (
                        <ShortcutHint id={item.shortcut} className={HINT_CLASS} />
                      )}
                    </SidebarMenuButton>
                    {item.to === "/review" && dueCount > 0 && (
                      <SidebarMenuBadge className="text-primary">
                        {dueCount.toLocaleString()}
                      </SidebarMenuBadge>
                    )}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <PinnedSidebarSection />
        <ProjectsSidebarSection />
      </SidebarContent>
      <SidebarFooter className="gap-1.5">
        <SyncIndicator />
        <SidebarMenu>
          {LIBRARY_ITEMS.map((item) => (
            <SidebarMenuItem key={item.to}>
              <SidebarMenuButton
                isActive={pathname.startsWith(item.to)}
                render={<Link to={item.to} />}
              >
                <item.icon />
                <span>{item.label}</span>
                {item.shortcut && <ShortcutHint id={item.shortcut} className={HINT_CLASS} />}
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
        <DesktopAppLink />
        <div className="flex items-center justify-between">
          <ThemeToggle />
          <ShortcutTooltip id="app.help" label="Shortcuts" side="top">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Shortcuts"
              className="text-muted-foreground [@media(pointer:coarse)]:hidden"
              onClick={() => helpStore.set(true)}
            >
              <KeyboardIcon />
            </Button>
          </ShortcutTooltip>
        </div>
        <SignOutButton />
      </SidebarFooter>
    </Sidebar>
  );
}

export default AppSidebar;
