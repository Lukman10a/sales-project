import Link from "next/link";
import { cn } from "@/lib/utils";

/** The LUXA wordmark: a black tile with a cyan dot, then the name. */
export function Wordmark({
  href = "/",
  className,
}: {
  href?: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      aria-label="LUXA home"
      className={cn(
        "inline-flex items-center gap-2 rounded-control text-[17px] font-semibold tracking-display text-ink",
        className,
      )}
    >
      <span
        aria-hidden
        className="relative flex h-7 w-7 items-center justify-center rounded-[8px] bg-btn text-[13px] font-bold text-btn-fg"
      >
        L
        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-brand ring-2 ring-page" />
      </span>
      LUXA
    </Link>
  );
}
