import Link from "next/link";

import { AppNav } from "@/components/app-nav";
import { requireUser } from "@/server/auth";
import { signOutAction } from "@/server/actions/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-indigo-700 focus:shadow"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between gap-3 px-4">
          <Link href="/parties" className="flex items-center gap-2 font-semibold text-slate-900">
            <span
              aria-hidden="true"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-sm text-white"
            >
              P
            </span>
            Party Planner
          </Link>
          <div className="flex items-center gap-1">
            <span className="hidden max-w-40 truncate text-sm text-slate-500 sm:block">
              {user.fullName}
            </span>
            <form action={signOutAction}>
              <button
                type="submit"
                className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-4 pt-6 pb-28">{children}</main>

      <AppNav />
    </div>
  );
}
