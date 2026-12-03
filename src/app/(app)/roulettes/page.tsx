import type { Metadata } from "next";

import { EmptyState, PageHeader } from "@/components/ui";
import { requireUser } from "@/server/auth";

export const metadata: Metadata = { title: "Roulettes" };

export default async function RoulettesPage() {
  await requireUser("/roulettes");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Roulettes"
        description="Gift draws for the parties you are part of."
      />
      <EmptyState
        title="No draws yet"
        description="When an organizer runs an exchange-gift draw, your assignment appears here."
      />
    </div>
  );
}
