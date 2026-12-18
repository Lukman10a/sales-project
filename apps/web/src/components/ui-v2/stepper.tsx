"use client";

import * as React from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export interface StepperProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Accessible name, e.g. "Quantity of Rice 50kg". */
  label: string;
  className?: string;
}

/** A −/+ quantity control; the buttons stop at min and max. */
export function Stepper({
  value,
  onChange,
  min = 0,
  max = Number.POSITIVE_INFINITY,
  step = 1,
  label,
  className,
}: StepperProps) {
  const set = (next: number) => onChange(Math.min(max, Math.max(min, next)));
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "inline-flex h-9 items-center rounded-control border border-line bg-page",
        className,
      )}
    >
      <button
        type="button"
        aria-label={`Decrease ${label}`}
        disabled={value <= min}
        onClick={() => set(value - step)}
        className="flex h-full w-9 items-center justify-center text-ink hover:bg-chip disabled:opacity-40 rounded-l-control"
      >
        <Minus aria-hidden className="h-4 w-4" />
      </button>
      <output
        aria-live="polite"
        className="min-w-[2.5rem] text-center font-mono text-sm tabular-nums text-ink"
      >
        {value}
      </output>
      <button
        type="button"
        aria-label={`Increase ${label}`}
        disabled={value >= max}
        onClick={() => set(value + step)}
        className="flex h-full w-9 items-center justify-center text-ink hover:bg-chip disabled:opacity-40 rounded-r-control"
      >
        <Plus aria-hidden className="h-4 w-4" />
      </button>
    </div>
  );
}
