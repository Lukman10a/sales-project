import * as React from "react";
import { cn } from "@/lib/utils";

export interface ChipProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** A selected filter chip. */
  selected?: boolean;
}

/** A toggleable filter chip (category filters, quick picks). */
export const Chip = React.forwardRef<HTMLButtonElement, ChipProps>(
  ({ selected = false, className, type, ...props }, ref) => (
    <button
      ref={ref}
      type={type ?? "button"}
      aria-pressed={selected}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[13px] font-medium transition-colors",
        selected
          ? "border-btn bg-btn text-btn-fg"
          : "border-line bg-chip text-ink hover:border-ghost",
        className,
      )}
      {...props}
    />
  ),
);
Chip.displayName = "Chip";
