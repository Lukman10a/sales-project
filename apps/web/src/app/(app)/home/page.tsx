"use client";

import Link from "next/link";
import { LayoutDashboard } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button, EmptyState, Panel } from "@/components/ui-v2";
import { canAccessPath } from "@/lib/route-guards";
import { BUSINESS_TIMEZONE } from "@/lib/businessDay";

function greeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** The new app home. The live dashboard moves here in T46. */
export default function HomePage() {
  const { user } = useAuth();
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: BUSINESS_TIMEZONE,
    }).format(new Date()),
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-display text-ink">
          {greeting(hour)}
          {user?.firstName ? `, ${user.firstName}` : ""}
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          {new Intl.DateTimeFormat("en-NG", {
            weekday: "long",
            day: "numeric",
            month: "long",
            timeZone: BUSINESS_TIMEZONE,
          }).format(new Date())}
        </p>
      </div>
      <Panel>
        <EmptyState
          icon={LayoutDashboard}
          title="Your new home is on its way"
          description="Today's sales, stock alerts and your daily brief will live here."
          action={
            canAccessPath("/dashboard", user) ? (
              <Button asChild variant="ghost">
                <Link href="/dashboard">Open the dashboard</Link>
              </Button>
            ) : canAccessPath("/sales", user) ? (
              <Button asChild>
                <Link href="/sales">Start a sale</Link>
              </Button>
            ) : null
          }
        />
      </Panel>
    </div>
  );
}
