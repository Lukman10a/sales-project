"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { landingPathFor } from "@/lib/auth";
import { Button, Pill, StatCard } from "@/components/ui-v2";

export default function LandingPage() {
  const { isAuthenticated, isLoading, user } = useAuth();
  const router = useRouter();

  // Signed-in visitors go straight to their workspace.
  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace(user ? landingPathFor(user) : "/home");
    }
  }, [isAuthenticated, isLoading, user, router]);

  return (
    <>
      <section className="mx-auto max-w-6xl px-4 pb-12 pt-16 text-center sm:px-6 sm:pt-24">
        <Pill tone="accent" dot className="mb-6">
          14-day free trial · no card needed
        </Pill>
        <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-display text-ink sm:text-6xl">
          Run your shop, not spreadsheets.
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-base text-ink-muted sm:text-lg">
          Sell fast at the counter, know what&apos;s running low, and see your real
          profit every day, in naira, on any phone.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button asChild size="lg">
            <Link href="/auth/signup">
              Start free trial <ArrowRight aria-hidden className="h-4 w-4" />
            </Link>
          </Button>
          <Button asChild size="lg" variant="ghost">
            <Link href="/sign-in">Sign in</Link>
          </Button>
        </div>
      </section>

      <section aria-label="Preview" className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="rounded-[20px] bg-stage p-4 sm:p-10">
          <div className="mx-auto grid max-w-4xl gap-3 rounded-panel border border-line bg-page p-4 shadow-float sm:grid-cols-3 sm:p-6">
            <StatCard label="Today's sales" value="₦184,200" delta="+12%" hint="vs yesterday" />
            <StatCard label="Profit today" value="₦41,750" delta="+8%" hint="after cost of goods" />
            <StatCard label="Low on stock" value="6" hint="items to reorder" />
          </div>
        </div>
      </section>
    </>
  );
}
