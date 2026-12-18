"use client";

import { useTheme } from "next-themes";
import { Toaster as Sonner, toast } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

/** The app's toaster (sonner), styled with the LUXA tokens. */
export function Toaster(props: ToasterProps) {
  const { resolvedTheme } = useTheme();
  return (
    <Sonner
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      position="bottom-right"
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:rounded-panel group-[.toaster]:border-line group-[.toaster]:bg-page group-[.toaster]:text-ink group-[.toaster]:shadow-float group-[.toaster]:font-sans",
          description: "group-[.toast]:text-ink-muted",
          actionButton: "group-[.toast]:bg-btn group-[.toast]:text-btn-fg",
          cancelButton: "group-[.toast]:bg-chip group-[.toast]:text-ink",
        },
      }}
      {...props}
    />
  );
}

export { toast };
