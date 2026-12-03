import type { Metadata } from "next";

import { EmptyState, PageHeader } from "@/components/ui";
import { requireUser } from "@/server/auth";

export const metadata: Metadata = { title: "Parties" };

export default async function PartiesPage() {
  await requireUser("/parties");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Parties"
        description="Your parties, plus public parties you can join."
      />
      <EmptyState
        title="No parties yet"
        description="Create a party to settle the date and place with your group."
      />
    </div>
  );
}
