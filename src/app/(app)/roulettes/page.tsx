import type { Metadata } from "next";
import Link from "next/link";
import { format } from "date-fns";

import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { requireUser } from "@/server/auth";
import { listMyDraws } from "@/server/draw";

export const metadata: Metadata = { title: "Roulettes" };

export default async function RoulettesPage() {
  const user = await requireUser("/roulettes");
  const draws = await listMyDraws(user.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Roulettes"
        description="Your exchange-gift assignments, one per party."
      />

      {draws.length === 0 ? (
        <EmptyState
          title="No draws yet"
          description="When an organizer runs the gift draw for one of your parties, your assignment appears here."
        />
      ) : (
        <ul className="space-y-3">
          {draws.map((draw) => (
            <li key={draw.partyId}>
              <Link
                href={`/parties/${draw.partyId}/roulette`}
                className="block rounded-2xl border border-line bg-surface p-4 shadow-xs transition hover:border-brand-soft-line"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="truncate font-semibold text-ink">{draw.partyName}</p>
                  {draw.drawnAt ? (
                    <Badge tone="neutral">{format(draw.drawnAt, "d MMM yyyy")}</Badge>
                  ) : null}
                </div>

                {draw.receiverName ? (
                  <p className="mt-2 text-sm text-ink-muted">
                    You are buying a gift for{" "}
                    <span className="font-semibold text-ink">
                      {draw.receiverName}
                    </span>
                    .
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-ink-subtle">
                    You joined after this draw — ask the organizer to unlock the roulette and run it again.
                  </p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
