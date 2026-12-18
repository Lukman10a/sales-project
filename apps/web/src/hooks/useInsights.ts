"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import type { Insight } from "@/types/aiInsightTypes";

/** The business's current insights (GET /insights; needs reports.view_profit). */
export function useInsights(enabled = true) {
  return useQuery({
    queryKey: ["insights"],
    queryFn: () => api.get<Insight[]>("/insights?limit=20"),
    enabled,
    staleTime: 5 * 60_000,
  });
}
