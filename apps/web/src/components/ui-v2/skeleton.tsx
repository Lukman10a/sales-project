import * as React from "react";
import { cn } from "@/lib/utils";

/** A loading placeholder; hidden from assistive tech. */
export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden
      data-skeleton=""
      className={cn("animate-pulse rounded-control bg-chip", className)}
      {...props}
    />
  );
}
