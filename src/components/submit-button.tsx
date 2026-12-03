"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

import { cn, primaryButtonClass } from "@/components/ui";

export function SubmitButton({
  children,
  pendingLabel = "Working…",
  className,
}: {
  children: ReactNode;
  pendingLabel?: string;
  className?: string;
}) {
  const { pending } = useFormStatus();

  return (
    <button type="submit" disabled={pending} className={cn(primaryButtonClass, className)}>
      {pending ? pendingLabel : children}
    </button>
  );
}
