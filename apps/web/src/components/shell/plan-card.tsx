"use client";

import Link from "next/link";
import { useBilling } from "@/hooks/useBilling";

/** Plan name and trial days in the sidebar (owners; GET /billing). */
export function PlanCard({ enabled }: { enabled: boolean }) {
  const { data } = useBilling(enabled);
  if (!enabled || !data) return null;

  const trial = data.status === "trialing" && data.trialDaysLeft !== null;
  const lapsed = data.access === "read_only" || data.status === "expired";
  return (
    <Link
      href="/settings"
      className="block rounded-panel border border-brand-line bg-brand-soft px-3 py-2.5"
    >
      <p className="text-xs font-medium text-brand-ink">{data.planName} plan</p>
      <p className="mt-0.5 text-[13px] text-ink">
        {lapsed
          ? "Read-only: renew to keep selling"
          : trial
            ? `${data.trialDaysLeft} day${data.trialDaysLeft === 1 ? "" : "s"} left in trial`
            : data.renewsOn
              ? `Renews ${new Date(data.renewsOn).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}`
              : "Manage plan"}
      </p>
    </Link>
  );
}
