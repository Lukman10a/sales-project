import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useInsights } from "./useInsights";

const apiMock = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ api: apiMock }));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("useInsights", () => {
  beforeEach(() => apiMock.get.mockReset());

  it("loads the business's insights from the API, not mock data", async () => {
    const insight = {
      id: "restock:p1",
      type: "restock",
      priority: "high",
      title: "Restock Rice",
      description: "2 left",
      impact: "Avoid lost sales",
      action: "Order 20",
      metrics: [],
    };
    apiMock.get.mockResolvedValue([insight]);
    const { result } = renderHook(() => useInsights(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(apiMock.get).toHaveBeenCalledWith("/insights?limit=20");
    expect(result.current.data).toEqual([insight]);
  });

  it("does not call the API while disabled", () => {
    renderHook(() => useInsights(false), { wrapper });
    expect(apiMock.get).not.toHaveBeenCalled();
  });
});
