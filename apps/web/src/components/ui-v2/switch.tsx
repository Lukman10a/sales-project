"use client";

import * as React from "react";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { cn } from "@/lib/utils";

export interface SwitchProps
  extends React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root> {
  /** Visible label; also the switch's accessible name. */
  label?: React.ReactNode;
  description?: React.ReactNode;
}

/** An on/off switch, labelled. */
export const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitive.Root>,
  SwitchProps
>(({ label, description, className, id, ...props }, ref) => {
  const autoId = React.useId();
  const switchId = id ?? autoId;
  const descId = description ? `${switchId}-desc` : undefined;
  const control = (
    <SwitchPrimitive.Root
      ref={ref}
      id={switchId}
      aria-describedby={descId}
      className={cn(
        "peer inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border border-transparent bg-ghost transition-colors disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-brand-ink",
        !label && className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="pointer-events-none block h-5 w-5 rounded-full bg-page shadow-sm transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0.5" />
    </SwitchPrimitive.Root>
  );
  if (!label) return control;
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div className="space-y-0.5">
        <label htmlFor={switchId} className="text-sm font-medium text-ink">
          {label}
        </label>
        {description && (
          <p id={descId} className="text-[13px] text-ink-muted">
            {description}
          </p>
        )}
      </div>
      {control}
    </div>
  );
});
Switch.displayName = "Switch";
