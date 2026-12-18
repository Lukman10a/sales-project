"use client";

import { usePathname } from "next/navigation";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { VerifyEmailBanner } from "@/components/auth/VerifyEmailBanner";
import { useAuth } from "@/contexts/AuthContext";
import { canAccessPath } from "@/lib/route-guards";
import { BottomTabs } from "./bottom-tabs";
import { Sidebar } from "./sidebar";
import { TopBar } from "./top-bar";

/**
 * The signed-in app frame (T43): 244px sidebar and 60px top bar on desktop,
 * a bottom tab bar under 760px. Access is still decided per route.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const { user } = useAuth();

  return (
    <ProtectedRoute access={(u) => canAccessPath(pathname, u)}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-control focus:bg-btn focus:px-3 focus:py-2 focus:text-sm focus:text-btn-fg"
      >
        Skip to content
      </a>
      <div className="min-h-screen bg-page">
        <Sidebar />
        <div className="min-[760px]:pl-[244px]">
          <TopBar />
          <main
            id="main"
            className="px-4 pb-24 pt-5 min-[760px]:px-6 min-[760px]:pb-10 min-[760px]:pt-6"
          >
            <VerifyEmailBanner user={user} />
            {children}
          </main>
        </div>
        <BottomTabs />
      </div>
    </ProtectedRoute>
  );
}
