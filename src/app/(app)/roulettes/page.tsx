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
                className="block rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-indigo-300"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="truncate font-semibold text-slate-900">{draw.partyName}</p>
                  {draw.drawnAt ? (
                    <Badge tone="neutral">{format(draw.drawnAt, "d MMM yyyy")}</Badge>
                  ) : null}
                </div>

                {draw.receiverName ? (
                  <p className="mt-2 text-sm text-slate-700">
                    You are buying a gift for{" "}
                    <span className="font-semibold text-slate-900">
                      {draw.receiverName}
                    </span>
                    .
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-slate-500">
                    You joined after this draw — ask the organizer to run it again.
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
