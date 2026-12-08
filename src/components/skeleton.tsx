import { cn } from "@/components/ui";

/**
 * One placeholder block.
 *
 * Server-safe on purpose: the `(app)` loading boundary renders before any page
 * data exists, so it must not depend on a hook or a request API.
 */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-lg bg-surface-muted motion-reduce:animate-none",
        className,
      )}
    />
  );
}

/**
 * The generic `(app)` loading state.
 *
 * One polite status region carries the whole announcement; every visual block
 * sits inside an `aria-hidden` wrapper so a screen reader hears "Loading page"
 * once instead of a dozen meaningless boxes. No `aria-busy`: a live region that
 * is still busy when it unmounts may never be announced at all.
 */
export function PageSkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-6">
      <span className="sr-only">Loading page…</span>
      <div aria-hidden="true" className="space-y-6">
        <div className="space-y-3">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
    </div>
  );
}
