import { PageSkeleton } from "@/components/skeleton";

/**
 * Soft-navigation boundary for every `(app)` route. The `(app)` layout stays
 * mounted, so this replaces only the page segment while its RSC payload
 * resolves.
 */
export default function Loading() {
  return <PageSkeleton />;
}
