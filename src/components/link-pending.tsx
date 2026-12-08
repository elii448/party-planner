"use client";

import { useLinkStatus } from "next/link";

import { cn } from "@/components/ui";

/**
 * A thin bar at the bottom edge of a `<Link>`.
 *
 * `useLinkStatus` reports the navigation state of the nearest `<Link>`, so the
 * bar must live inside the anchor; it is decorative because the link itself
 * already announces its destination, and a second live region would double every
 * navigation. The `data-pending` attribute is the E2E contract.
 */
export function PendingBar({ pending }: { pending: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-pending={pending ? "true" : "false"}
      className={cn(
        "pointer-events-none absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-brand transition-opacity",
        pending ? "animate-pulse opacity-100 motion-reduce:animate-none" : "opacity-0",
      )}
    />
  );
}

export function LinkPending() {
  const { pending } = useLinkStatus();
  return <PendingBar pending={pending} />;
}
