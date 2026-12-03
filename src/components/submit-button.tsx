"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

import { cn, primaryButtonClass } from "@/components/ui";

const inlineButtonClass =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-on-brand shadow-sm transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-60";

export function SubmitButton({
  children,
  pendingLabel = "Working…",
  className,
  inline = false,
}: {
  children: ReactNode;
  pendingLabel?: string;
  className?: string;
  /** Inline buttons sit inside cards; the default button fills the form width. */
  inline?: boolean;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className={cn(inline ? inlineButtonClass : primaryButtonClass, className)}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}
