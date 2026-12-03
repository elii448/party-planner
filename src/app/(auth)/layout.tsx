import Link from "next/link";

import { ThemeSwitch } from "@/components/theme-switch";
import { getTheme } from "@/server/theme";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const theme = await getTheme();

  return (
    <div className="relative flex min-h-dvh flex-col justify-center bg-page px-4 py-12">
      {/* Absolute, not in flow: an in-flow control would push the centred card down. */}
      <div className="absolute top-3 right-3 z-10">
        <ThemeSwitch initialTheme={theme} />
      </div>
      <div className="mx-auto w-full max-w-sm">
        <Link
          href="/"
          className="mb-8 flex items-center justify-center gap-2 text-lg font-bold text-ink"
        >
          <span
            aria-hidden="true"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-on-brand"
          >
            P
          </span>
          Party Planner
        </Link>
        <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm">{children}</div>
      </div>
    </div>
  );
}
