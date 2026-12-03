import Link from "next/link";

import { cn } from "@/components/ui";

const base =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition";

export function PrimaryLink({
  href,
  children,
  className,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(base, "bg-indigo-600 text-white shadow-sm hover:bg-indigo-700", className)}
    >
      {children}
    </Link>
  );
}

export function SecondaryLink({
  href,
  children,
  className,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        base,
        "border border-slate-300 bg-white text-slate-700 shadow-xs hover:bg-slate-50",
        className,
      )}
    >
      {children}
    </Link>
  );
}
