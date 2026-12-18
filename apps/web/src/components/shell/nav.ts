import {
  BarChart3,
  Bell,
  Database,
  Home,
  LineChart,
  Package,
  Settings,
  ShoppingCart,
  Sparkles,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { AppUser } from "@/lib/api/roles";
import { canAccessPath } from "@/lib/route-guards";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Which live count, if any, shows beside it. */
  badge?: "lowStock" | "unread";
}

/** The sidebar's main section, in order. */
export const MAIN_NAV: readonly NavItem[] = [
  { label: "Home", href: "/home", icon: Home },
  { label: "Sell", href: "/sales", icon: ShoppingCart },
  { label: "Products", href: "/inventory", icon: Package, badge: "lowStock" },
  { label: "Reports", href: "/reports", icon: BarChart3 },
  { label: "Analytics", href: "/analytics", icon: LineChart },
  { label: "Staff", href: "/team", icon: Users },
  { label: "Insights", href: "/insights", icon: Sparkles },
];

/** The sidebar's lower section. */
export const SECONDARY_NAV: readonly NavItem[] = [
  { label: "Notifications", href: "/notifications", icon: Bell, badge: "unread" },
  { label: "Data", href: "/data", icon: Database },
  { label: "Settings", href: "/settings", icon: Settings },
];

/** Phone tab bar (under 760px): Sell sits raised in the middle. */
export const TAB_NAV = {
  left: [MAIN_NAV[0], MAIN_NAV[2]],
  center: MAIN_NAV[1],
  right: [MAIN_NAV[3], MAIN_NAV[5]],
} as const;

/** The items this user may open: the same rule the route guard enforces. */
export function visibleNav(
  items: readonly NavItem[],
  user: AppUser | null,
): NavItem[] {
  return items.filter((item) => canAccessPath(item.href, user));
}

/** Whether a nav item is the current section. */
export function isActive(href: string, pathname: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

const TITLES: Array<[string, string]> = [
  ["/home", "Home"],
  ["/dashboard", "Dashboard"],
  ["/sales", "Sell"],
  ["/inventory", "Products"],
  ["/reports", "Reports"],
  ["/analytics", "Analytics"],
  ["/team", "Staff"],
  ["/insights", "Insights"],
  ["/notifications", "Notifications"],
  ["/data", "Data"],
  ["/settings", "Settings"],
  ["/profile", "Profile"],
  ["/staff-profile", "Profile"],
];

/** The top bar's title for a pathname. */
export function titleFor(pathname: string): string {
  return TITLES.find(([href]) => isActive(href, pathname))?.[1] ?? "LUXA";
}
