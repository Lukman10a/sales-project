import * as React from "react";
import { cn } from "@/lib/utils";

const TONES = {
  ok: "bg-good-bg text-good",
  low: "bg-warn-bg text-warn",
  out: "bg-bad-bg text-bad",
  accent: "bg-brand-soft text-brand-ink",
  neutral: "bg-chip text-ink-muted",
} as const;

export type PillTone = keyof typeof TONES;

export interface PillProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: PillTone;
  /** A leading status dot. */
  dot?: boolean;
}

/** A small rounded status label: In stock, Low, Out, and the like. */
export function Pill({
  tone = "neutral",
  dot = false,
  className,
  children,
  ...props
}: PillProps) {
  return (
    <span
      data-tone={tone}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium",
        TONES[tone],
        className,
      )}
      {...props}
    >
      {dot && (
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      )}
      {children}
    </span>
  );
}
