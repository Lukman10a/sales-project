"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useInventoryData } from "@/contexts/InventoryDataContext";
import { useNotifications } from "@/contexts/NotificationContext";
import { Avatar } from "@/components/ui-v2";
import { cn } from "@/lib/utils";
import { MAIN_NAV, SECONDARY_NAV, isActive, visibleNav, type NavItem } from "./nav";
import { PlanCard } from "./plan-card";
import { ThemeToggle } from "./theme-toggle";
import { Wordmark } from "./wordmark";

const ROLE_LABEL: Record<string, string> = {
  owner: "Owner",
  apprentice: "Staff",
};

function NavLinks({
  items,
  pathname,
  counts,
}: {
  items: NavItem[];
  pathname: string;
  counts: Record<NonNullable<NavItem["badge"]>, number>;
}) {
  return (
    <ul className="space-y-0.5">
      {items.map((item) => {
        const active = isActive(item.href, pathname);
        const count = item.badge ? counts[item.badge] : 0;
        const Icon = item.icon;
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-9 items-center gap-2.5 rounded-control px-2.5 text-sm transition-colors",
                active
                  ? "bg-chip font-medium text-ink"
                  : "text-ink-muted hover:bg-chip/60 hover:text-ink",
              )}
            >
              <Icon aria-hidden className="h-4 w-4" />
              <span className="flex-1">{item.label}</span>
              {count > 0 && (
                <span
                  className={cn(
                    "min-w-[1.25rem] rounded-full px-1.5 text-center font-mono text-[11px] font-medium tabular-nums",
                    item.badge === "lowStock"
                      ? "bg-warn-bg text-warn"
                      : "bg-brand-soft text-brand-ink",
                  )}
                >
                  {count}
                  <span className="sr-only">
                    {item.badge === "lowStock" ? " low on stock" : " unread"}
                  </span>
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** The 244px desktop sidebar (hidden under 760px, where tabs take over). */
export function Sidebar() {
  const pathname = usePathname() ?? "";
  const { user, logout } = useAuth();
  const { lowStockItems } = useInventoryData();
  const { unreadCount } = useNotifications();
  const counts = { lowStock: lowStockItems, unread: unreadCount };
  const name = user ? `${user.firstName} ${user.lastName}`.trim() : "";
  const profileHref = user?.role === "owner" ? "/profile" : "/staff-profile";

  return (
    <aside
      aria-label="Main"
      className="fixed inset-y-0 left-0 z-30 hidden w-[244px] flex-col border-r border-line bg-page min-[760px]:flex"
    >
      <div className="flex h-[60px] items-center px-5">
        <Wordmark href="/home" />
      </div>

      <div className="mx-3 mb-3 rounded-panel border border-line bg-panel px-3 py-2.5">
        <p className="truncate text-sm font-semibold text-ink">
          {user?.businessName || "Your store"}
        </p>
        <p className="text-xs text-ink-muted">
          {ROLE_LABEL[user?.role ?? ""] ?? "Staff"}
        </p>
      </div>

      <nav aria-label="Sections" className="flex-1 overflow-y-auto px-3">
        <NavLinks items={visibleNav(MAIN_NAV, user)} pathname={pathname} counts={counts} />
        <div className="my-3 border-t border-line-2" />
        <NavLinks
          items={visibleNav(SECONDARY_NAV, user)}
          pathname={pathname}
          counts={counts}
        />
      </nav>

      <div className="space-y-3 p-3">
        <PlanCard enabled={user?.role === "owner"} />
        <div className="flex items-center gap-2.5 rounded-panel px-1.5 py-1">
          <Link
            href={profileHref}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-control"
          >
            <Avatar name={name || "You"} size="sm" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-ink">
                {name || "You"}
              </span>
              <span className="block truncate text-xs text-ink-muted">
                {user?.email}
              </span>
            </span>
          </Link>
          <button
            type="button"
            onClick={() => void logout()}
            aria-label="Sign out"
            className="flex h-8 w-8 items-center justify-center rounded-control text-ink-muted hover:bg-chip hover:text-ink"
          >
            <LogOut aria-hidden className="h-4 w-4" />
          </button>
        </div>
        <ThemeToggle className="w-full justify-between" />
      </div>
    </aside>
  );
}
