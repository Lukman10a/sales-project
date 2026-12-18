"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { canAccessPath } from "@/lib/route-guards";
import { cn } from "@/lib/utils";
import { TAB_NAV, isActive, type NavItem } from "./nav";

function Tab({ item, pathname }: { item: NavItem; pathname: string }) {
  const active = isActive(item.href, pathname);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium",
        active ? "text-ink" : "text-ink-muted",
      )}
    >
      <Icon aria-hidden className="h-5 w-5" />
      {item.label}
    </Link>
  );
}

/** Phone navigation under 760px: Home, Products, Sell (raised), Reports, Staff. */
export function BottomTabs() {
  const pathname = usePathname() ?? "";
  const { user } = useAuth();
  const allowed = (item: NavItem) => canAccessPath(item.href, user);
  const Sell = TAB_NAV.center.icon;

  return (
    <nav
      aria-label="Tabs"
      className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-stretch border-t border-line bg-page pb-[env(safe-area-inset-bottom)] min-[760px]:hidden"
    >
      {TAB_NAV.left.filter(allowed).map((item) => (
        <Tab key={item.href} item={item} pathname={pathname} />
      ))}
      {allowed(TAB_NAV.center) && (
        <div className="flex flex-1 items-start justify-center">
          <Link
            href={TAB_NAV.center.href}
            aria-current={isActive(TAB_NAV.center.href, pathname) ? "page" : undefined}
            className="-mt-5 flex h-14 w-14 flex-col items-center justify-center rounded-full bg-btn text-btn-fg shadow-float ring-4 ring-page"
          >
            <Sell aria-hidden className="h-5 w-5" />
            <span className="text-[10px] font-semibold">Sell</span>
          </Link>
        </div>
      )}
      {TAB_NAV.right.filter(allowed).map((item) => (
        <Tab key={item.href} item={item} pathname={pathname} />
      ))}
    </nav>
  );
}
