"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Monitor, Moon, Sun } from "lucide-react";
import { Segmented } from "@/components/ui-v2";

type ThemeChoice = "light" | "dark" | "system";

/** Light / Dark / System, saved by next-themes. */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  // The stored theme is only known in the browser; render a stable value first.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const value = (mounted ? theme : "system") as ThemeChoice;

  return (
    <Segmented<ThemeChoice>
      label="Theme"
      size="sm"
      value={value}
      onChange={setTheme}
      className={className}
      options={[
        { value: "light", label: <Sun aria-label="Light" className="h-3.5 w-3.5" /> },
        { value: "dark", label: <Moon aria-label="Dark" className="h-3.5 w-3.5" /> },
        { value: "system", label: <Monitor aria-label="System" className="h-3.5 w-3.5" /> },
      ]}
    />
  );
}
