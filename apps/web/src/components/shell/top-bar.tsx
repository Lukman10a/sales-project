"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, Plus, Search } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useNotifications } from "@/contexts/NotificationContext";
import { Button } from "@/components/ui-v2";
import { canAccessPath } from "@/lib/route-guards";
import { titleFor } from "./nav";
import { Wordmark } from "./wordmark";

/** The 60px top bar: title, product search, notifications, New sale. */
export function TopBar() {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const { user } = useAuth();
  const { unreadCount } = useNotifications();
  const [query, setQuery] = useState("");
  const canSearch = canAccessPath("/inventory", user);
  const canSell = canAccessPath("/sales", user);

  return (
    <header className="sticky top-0 z-20 flex h-[60px] items-center gap-3 border-b border-line bg-page/90 px-4 backdrop-blur min-[760px]:px-6">
      <Wordmark href="/home" className="min-[760px]:hidden" />
      {/* Pages own their <h1>; this is the section label. */}
      <p className="hidden text-[15px] font-semibold tracking-tight text-ink min-[760px]:block">
        {titleFor(pathname)}
      </p>

      <div className="ml-auto flex items-center gap-2">
        {canSearch && (
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const q = query.trim();
              router.push(q ? `/inventory?q=${encodeURIComponent(q)}` : "/inventory");
            }}
            className="relative hidden lg:block"
          >
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products"
              aria-label="Search products"
              className="h-9 w-64 rounded-control border border-line bg-panel pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus-visible:border-brand-ink focus-visible:outline-none"
            />
          </form>
        )}

        <Link
          href="/notifications"
          aria-label={
            unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"
          }
          className="relative flex h-9 w-9 items-center justify-center rounded-control text-ink-muted hover:bg-chip hover:text-ink"
        >
          <Bell aria-hidden className="h-[18px] w-[18px]" />
          {unreadCount > 0 && (
            <span
              aria-hidden
              className="absolute right-2 top-2 h-2 w-2 rounded-full bg-brand ring-2 ring-page"
            />
          )}
        </Link>

        {canSell && (
          <Button asChild size="sm" className="hidden min-[760px]:inline-flex">
            <Link href="/sales">
              <Plus aria-hidden className="h-4 w-4" />
              New sale
            </Link>
          </Button>
        )}
      </div>
    </header>
  );
}
