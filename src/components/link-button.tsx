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
      className={cn(base, "bg-brand text-on-brand shadow-sm hover:bg-brand-hover", className)}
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
        "border border-line-strong bg-surface text-ink-muted shadow-xs hover:bg-surface-muted",
        className,
      )}
    >
      {children}
    </Link>
  );
}
