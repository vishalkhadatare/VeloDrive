import React from "react";
import {
  BarChart3,
  Clock,
  Copy,
  FileBarChart2,
  FolderTree,
  HardDrive,
  History,
  Info,
  LayoutDashboard,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sun,
  Trash2,
  User,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useStorageStore } from "@/store/useStorageStore";
import type { NavPage } from "@/types/storage";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { VeloDriveLogo } from "@/components/brand/VeloDriveLogo";

interface NavItem {
  id: NavPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "quick-scan", label: "Quick Scan", icon: Zap },
  { id: "deep-scan", label: "Deep Scan", icon: HardDrive },
  { id: "duplicates", label: "Duplicate Finder", icon: Copy },
  { id: "large-files", label: "Large Files", icon: FileBarChart2 },
  { id: "old-files", label: "Old & Unused Files", icon: Clock },
  { id: "storage-analyzer", label: "Storage Analyzer", icon: FolderTree },
  { id: "cleanup-center", label: "Cleanup Center", icon: Trash2 },
  { id: "scan-history", label: "Scan History", icon: History },
  { id: "snapshot", label: "Scan Snapshot", icon: BarChart3 },
  { id: "profile", label: "Profile", icon: User },
  { id: "settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const {
    activePage,
    setActivePage,
    sidebarCollapsed,
    setSidebarCollapsed,
    settings,
    updateTheme,
    setAboutOpen,
    selectedForDeletion,
    user,
  } = useStorageStore();

  const selectedCount = Object.keys(selectedForDeletion).length;
  const isDark =
    settings.theme === "dark" ||
    (settings.theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  const toggleTheme = () => {
    updateTheme(isDark ? "light" : "dark");
  };

  return (
    <aside
      className={cn(
        "relative flex h-full flex-col justify-between border-r border-border bg-bg-sidebar transition-[width] duration-200 select-none shrink-0",
        sidebarCollapsed ? "w-[68px]" : "w-[252px]"
      )}
    >
      {/* Top logo & collapse toggle */}
      <div
        className={cn(
          "flex h-14 shrink-0 items-center border-b border-border-divider px-3.5",
          sidebarCollapsed ? "justify-center" : "justify-between"
        )}
      >
        {!sidebarCollapsed && (
          <div className="flex items-center gap-2.5 min-w-0">
            <VeloDriveLogo size="sm" />
            <div className="flex flex-col leading-tight min-w-0">
              <span className="text-[14px] font-semibold tracking-tight text-text-primary truncate">
                VeloDrive
              </span>
              <span className="text-[10px] tracking-wide text-text-muted truncate">
                Intelligent Disk Engine
              </span>
            </div>
          </div>
        )}

        <SimpleTooltip
          content={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          side="right"
        >
          <button
            type="button"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-text-secondary hover:bg-bg-hover hover:text-text-primary transition-colors"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4 stroke-[1.75]" />
            ) : (
              <PanelLeftClose className="h-4 w-4 stroke-[1.75]" />
            )}
          </button>
        </SimpleTooltip>
      </div>

      {/* Main Navigation: compact 36px (h-9) items */}
      <nav className="flex-1 min-h-0 overflow-y-auto px-2.5 py-2.5 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          const showSelectionBadge =
            item.id === "cleanup-center" && selectedCount > 0;

          return (
            <SimpleTooltip
              key={item.id}
              content={item.label}
              side="right"
              disabled={!sidebarCollapsed}
            >
              <button
                type="button"
                onClick={() => setActivePage(item.id)}
                className={cn(
                  "relative flex h-9 w-full items-center gap-3 rounded-full px-3.5 text-[13px] transition-all duration-150",
                  sidebarCollapsed && "justify-center px-0 h-9 w-9 mx-auto",
                  active
                    ? "bg-gradient-to-r from-[#4285F4]/12 via-bg-hover to-bg-hover/50 text-text-primary font-semibold ring-1 ring-[#4285F4]/20"
                    : "text-text-secondary hover:bg-bg-hover/70 hover:text-text-primary"
                )}
              >
                {active && !sidebarCollapsed && (
                  <span
                    aria-hidden="true"
                    className="absolute left-1.5 top-1/2 -translate-y-1/2 h-4 w-[3px] rounded-full aurora-4color"
                  />
                )}
                <Icon className="h-4 w-4 shrink-0 stroke-[1.75]" />
                {!sidebarCollapsed && (
                  <span className="flex-1 truncate text-left">{item.label}</span>
                )}
                {!sidebarCollapsed && showSelectionBadge && (
                  <span className="rounded-full border border-border bg-bg-secondary px-2 py-0.5 text-[10px] font-medium tabular-nums text-text-primary">
                    {selectedCount}
                  </span>
                )}
              </button>
            </SimpleTooltip>
          );
        })}
      </nav>

      {/* Bottom Sidebar with generous padding */}
      <div className="shrink-0 border-t border-border-divider px-2.5 pt-2.5 pb-4 space-y-0.5">
        {user && (
          <SimpleTooltip
            content={`${user.fullName} (@${user.username})`}
            side="right"
            disabled={!sidebarCollapsed}
          >
            <button
              type="button"
              onClick={() => setActivePage("profile")}
              className={cn(
                "flex w-full items-center gap-3 rounded-full px-3.5 py-1.5 text-xs text-text-primary hover:bg-bg-hover transition-colors",
                sidebarCollapsed && "justify-center px-0 h-8 w-8 mx-auto"
              )}
            >
              <User className="h-4 w-4 shrink-0 stroke-[1.75]" />
              {!sidebarCollapsed && (
                <span className="truncate font-medium">{user.fullName}</span>
              )}
            </button>
          </SimpleTooltip>
        )}

        <SimpleTooltip
          content={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
          side="right"
          disabled={!sidebarCollapsed}
        >
          <button
            type="button"
            onClick={toggleTheme}
            className={cn(
              "flex w-full items-center gap-3 rounded-full px-3.5 py-1.5 text-xs text-text-secondary hover:bg-bg-hover hover:text-text-primary transition-colors",
              sidebarCollapsed && "justify-center px-0 h-8 w-8 mx-auto"
            )}
          >
            {isDark ? (
              <Sun className="h-4 w-4 shrink-0 stroke-[1.75]" />
            ) : (
              <Moon className="h-4 w-4 shrink-0 stroke-[1.75]" />
            )}
            {!sidebarCollapsed && (
              <span>{isDark ? "Light Mode" : "Dark Mode"}</span>
            )}
          </button>
        </SimpleTooltip>

        <SimpleTooltip
          content="Settings"
          side="right"
          disabled={!sidebarCollapsed}
        >
          <button
            type="button"
            onClick={() => setActivePage("settings")}
            className={cn(
              "flex w-full items-center gap-3 rounded-full px-3.5 py-2 text-xs text-text-secondary hover:bg-bg-hover hover:text-text-primary transition-colors",
              sidebarCollapsed && "justify-center px-0 h-9 w-9 mx-auto"
            )}
          >
            <Settings className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span>Preferences</span>}
          </button>
        </SimpleTooltip>

        <SimpleTooltip
          content="About VeloDrive"
          side="right"
          disabled={!sidebarCollapsed}
        >
          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            className={cn(
              "flex w-full items-center gap-3 rounded-full px-3.5 py-1.5 text-xs text-text-secondary hover:bg-bg-hover hover:text-text-primary transition-colors",
              sidebarCollapsed && "justify-center px-0 h-8 w-8 mx-auto"
            )}
          >
            <Info className="h-4 w-4 shrink-0 stroke-[1.75]" />
            {!sidebarCollapsed && (
              <span className="flex flex-1 items-center justify-between">
                <span>About VeloDrive</span>
                <span className="text-[10px] text-text-muted">v1.0.0</span>
              </span>
            )}
          </button>
        </SimpleTooltip>
      </div>
    </aside>
  );
}
