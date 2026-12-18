import { Wordmark } from "@/components/shell/wordmark";
import { ThemeToggle } from "@/components/shell/theme-toggle";

/** Sign-in, sign-up and recovery: the form on the left, a calm panel right. */
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-screen bg-page lg:grid-cols-2">
      <div className="flex flex-col px-6 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Wordmark />
          <ThemeToggle />
        </div>
        <main className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-md">{children}</div>
        </main>
        <p className="text-xs text-ink-muted">
          © {new Date().getFullYear()} LUXA · Made for Nigerian shops
        </p>
      </div>

      <aside
        aria-hidden
        className="relative hidden overflow-hidden bg-stage lg:flex lg:items-center lg:justify-center"
      >
        <div className="w-[420px] rounded-panel border border-line bg-page p-6 shadow-float">
          <p className="text-[13px] text-ink-muted">Today&apos;s sales</p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums tracking-tight text-ink">
            ₦184,200
          </p>
          <p className="mt-1 text-xs font-medium text-good">↑ 12% vs yesterday</p>
          <div className="mt-6 flex h-24 items-end gap-2">
            {[38, 52, 44, 70, 58, 86, 64].map((h, i) => (
              <span
                key={i}
                className={i === 5 ? "flex-1 rounded-t bg-brand" : "flex-1 rounded-t bg-[hsl(var(--chart-2))]"}
                style={{ height: `${h}%` }}
              />
            ))}
          </div>
          <div className="mt-6 space-y-2 border-t border-line-2 pt-4 text-sm">
            <div className="flex justify-between text-ink">
              <span>Rice 50kg</span>
              <span className="rounded-full bg-warn-bg px-2 text-xs font-medium leading-5 text-warn">
                3 left
              </span>
            </div>
            <div className="flex justify-between text-ink">
              <span>Peak Milk 400g</span>
              <span className="rounded-full bg-good-bg px-2 text-xs font-medium leading-5 text-good">
                In stock
              </span>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
