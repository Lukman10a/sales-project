import * as React from "react";
import { cn } from "@/lib/utils";

/** Up to two initials from a display name ("Kemi Adeyemi" → "KA"). */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "";
  return (first + last).toUpperCase();
}

/** Tints that keep 4.5:1 for their text in both themes. */
const TINTS = [
  "bg-brand-soft text-brand-ink",
  "bg-good-bg text-good",
  "bg-warn-bg text-warn",
  "bg-bad-bg text-bad",
  "bg-chip text-ink",
] as const;

/** A stable tint per name, so the same person always gets the same colour. */
export function tintOf(name: string): (typeof TINTS)[number] {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return TINTS[hash % TINTS.length];
}

const SIZES = { sm: "h-7 w-7 text-[11px]", md: "h-9 w-9 text-xs", lg: "h-11 w-11 text-sm" };

export interface AvatarProps {
  name: string;
  size?: keyof typeof SIZES;
  className?: string;
}

export function Avatar({ name, size = "md", className }: AvatarProps) {
  return (
    <span
      role="img"
      aria-label={name}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold",
        SIZES[size],
        tintOf(name),
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  );
}
