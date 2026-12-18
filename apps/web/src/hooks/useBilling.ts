"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";

/** The slice of GET /billing the shell's plan card shows. */
export interface BillingSummary {
  plan: string;
  planName: string;
  status: "trialing" | "active" | "past_due" | "cancelled" | "expired" | string;
  access: string;
  trialDaysLeft: number | null;
  renewsOn: string | null;
}

/** The business's plan. GET /billing needs billing.manage, so owners only. */
export function useBilling(enabled: boolean) {
  return useQuery({
    queryKey: ["billing"],
    queryFn: () => api.get<BillingSummary>("/billing"),
    enabled,
    staleTime: 10 * 60_000,
  });
}
