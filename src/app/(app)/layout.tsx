import Link from "next/link";

import { AppNav } from "@/components/app-nav";
import { ThemeSwitch } from "@/components/theme-switch";
import { Tour } from "@/components/tour";
import { resolveTourPlan } from "@/lib/tour";
import { requireUser } from "@/server/auth";
import { getTheme } from "@/server/theme";
import { getTourFacts, getTourProgress } from "@/server/tour";
import { signOutAction } from "@/server/actions/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const theme = await getTheme();
  const [tourProgress, tourFacts] = await Promise.all([
    getTourProgress(user.id),
    getTourFacts(user.id),
  ]);
  const tourPlan = resolveTourPlan(tourFacts, tourProgress?.step);

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-brand-text focus:shadow"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-10 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between gap-2 px-4">
          <Link
            href="/parties"
            className="flex min-w-0 items-center gap-2 font-semibold text-ink"
          >
            <span
              aria-hidden="true"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand text-sm text-on-brand"
            >
              P
            </span>
            <span className="truncate">Party Planner</span>
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <ThemeSwitch initialTheme={theme} />
            <span className="hidden max-w-40 truncate text-sm text-ink-subtle sm:block">
              {user.fullName}
            </span>
            <form action={signOutAction}>
              <button
                type="submit"
                className="rounded-lg px-2 py-1.5 text-sm font-medium text-ink-muted transition hover:bg-surface-muted hover:text-ink"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-4 pt-6 pb-28">{children}</main>

      <AppNav />
      <Tour plan={tourPlan} status={tourProgress?.status ?? null} />
    </div>
  );
}
