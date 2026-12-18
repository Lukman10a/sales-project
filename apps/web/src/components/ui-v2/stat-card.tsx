import * as React from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface StatCardProps {
  label: string;
  /** Pre-formatted figure, e.g. "₦184,200". Rendered in Geist Mono. */
  value: React.ReactNode;
  /** Change vs. the previous period, e.g. "+12%". */
  delta?: string;
  /** Whether the change is good, bad or neither. Defaults from the sign. */
  trend?: "up" | "down" | "flat";
  hint?: React.ReactNode;
  className?: string;
}

/** One headline number with its label and change. */
export function StatCard({
  label,
  value,
  delta,
  trend,
  hint,
  className,
}: StatCardProps) {
  const direction =
    trend ?? (delta?.startsWith("-") ? "down" : delta ? "up" : "flat");
  const Icon = direction === "down" ? ArrowDownRight : ArrowUpRight;
  return (
    <div
      className={cn(
        "rounded-panel border border-line bg-page p-5",
        className,
      )}
    >
      <p className="text-[13px] text-ink-muted">{label}</p>
      <p className="mt-2 font-mono text-2xl font-semibold tabular-nums tracking-tight text-ink">
        {value}
      </p>
      {(delta || hint) && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-muted">
          {delta && (
            <span
              data-trend={direction}
              className={cn(
                "inline-flex items-center gap-0.5 font-medium",
                direction === "up" && "text-good",
                direction === "down" && "text-bad",
              )}
            >
              {direction !== "flat" && <Icon aria-hidden className="h-3.5 w-3.5" />}
              {delta}
            </span>
          )}
          {hint}
        </p>
      )}
    </div>
  );
}
