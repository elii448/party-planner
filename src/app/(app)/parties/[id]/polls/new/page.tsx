import type { Metadata } from "next";
import Link from "next/link";

import { isPollType } from "@/lib/enums";
import { requirePartyManager } from "@/server/access";
import { requireUser } from "@/server/auth";
import { findDatePoll } from "@/server/polls";

import { PollForm } from "./poll-form";

export const metadata: Metadata = { title: "New poll" };

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ type?: string | string[] }>;
};

export default async function NewPollPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const { type } = await searchParams;
  const user = await requireUser(`/parties/${id}/polls/new`);
  await requirePartyManager(id, user.id);
  const datePoll = await findDatePoll(id);
  const initialType = typeof type === "string" && isPollType(type) ? type : undefined;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/parties/${id}/polls`}
          className="text-sm font-medium text-ink-subtle hover:text-ink"
        >
          ← Polls
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">New poll</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Members vote, then you close the poll to confirm the winning option.
        </p>
      </div>

      <PollForm partyId={id} hasDatePoll={Boolean(datePoll)} defaultType={initialType} />
    </div>
  );
}
