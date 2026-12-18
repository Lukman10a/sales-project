import * as React from "react";
import { cn } from "@/lib/utils";

export interface PanelProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  /** Heading shown in the panel's header row. */
  title?: React.ReactNode;
  /** Right-aligned header content (a link, a Segmented, a button). */
  action?: React.ReactNode;
  /** Remove the body padding (tables that run edge to edge). */
  flush?: boolean;
}

/** The basic surface: a bordered 12px card with an optional header row. */
export function Panel({
  title,
  action,
  flush = false,
  className,
  children,
  ...props
}: PanelProps) {
  const headingId = React.useId();
  return (
    <section
      aria-labelledby={title ? headingId : undefined}
      className={cn("rounded-panel border border-line bg-page", className)}
      {...props}
    >
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-line-2 px-5 py-3.5">
          {title && (
            <h2 id={headingId} className="text-sm font-semibold text-ink">
              {title}
            </h2>
          )}
          {action}
        </header>
      )}
      <div className={flush ? undefined : "p-5"}>{children}</div>
    </section>
  );
}
