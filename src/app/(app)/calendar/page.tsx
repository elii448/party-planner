import type { Metadata } from "next";

import { EmptyState, PageHeader } from "@/components/ui";
import { requireUser } from "@/server/auth";

export const metadata: Metadata = { title: "Calendar" };

export default async function CalendarPage() {
  await requireUser("/calendar");

  return (
    <div className="space-y-6">
      <PageHeader title="Calendar" description="Every confirmed party date." />
      <EmptyState
        title="Nothing confirmed yet"
        description="Once a party's date poll settles on a winner, the date shows up here."
      />
    </div>
  );
}
