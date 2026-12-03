import type { Metadata } from "next";
import Link from "next/link";

import { PrimaryLink } from "@/components/link-button";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { canManageParty, type PartyRole } from "@/lib/enums";
import { pollTitle } from "@/lib/labels";
import { requireActiveParty } from "@/server/access";
import { requireUser } from "@/server/auth";
import { findUserVote, listPolls, summarizePoll } from "@/server/polls";

export const metadata: Metadata = { title: "Polls" };

type PageProps = { params: Promise<{ id: string }> };

export default async function PollsPage({ params }: PageProps) {
  const { id } = await params;
  const user = await requireUser(`/parties/${id}/polls`);
  const access = await requireActiveParty(id, user.id);
  const canManage = canManageParty(access.membership.role as PartyRole);

  const polls = await listPolls(id);
  const items = polls.map((poll) => ({
    poll,
    summary: summarizePoll(poll),
    myVote: findUserVote(poll, user.id),
  }));

  const needsVote = items.filter((item) => item.poll.status === "OPEN" && !item.myVote);
  const voted = items.filter((item) => item.poll.status === "OPEN" && item.myVote);
  const completed = items.filter((item) => item.poll.status === "CLOSED");

  const hasDatePoll = polls.some((poll) => poll.type === "DATE");

  function renderPoll(item: (typeof items)[number]) {
    const { poll, summary, myVote } = item;
    return (
      <li key={poll.id}>
        <Link
          href={`/parties/${id}/polls/${poll.id}`}
          className="block rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-indigo-300 hover:shadow-sm"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-semibold text-slate-900">
                {pollTitle(poll.type, poll.topic, poll.round)}
              </p>
              <p className="mt-0.5 text-sm text-slate-500">
                {summary.options.length} options
                {poll.status === "CLOSED" || canManage
                  ? ` · ${summary.totalVotes} ${summary.totalVotes === 1 ? "vote" : "votes"}`
                  : ""}
              </p>
            </div>
            <Badge tone={poll.status === "OPEN" ? "success" : "neutral"}>
              {poll.status === "OPEN" ? "Open" : "Closed"}
            </Badge>
          </div>
          {myVote ? (
            <p className="mt-2 text-sm text-slate-600">You voted.</p>
          ) : null}
        </Link>
      </li>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/parties/${id}`}
          className="text-sm font-medium text-slate-500 hover:text-slate-800"
        >
          ← {access.party.name}
        </Link>
        <PageHeader
          title="Polls"
          description="Settle the date, the place, and anything else the group needs to decide."
          action={
            canManage ? <PrimaryLink href={`/parties/${id}/polls/new`}>New poll</PrimaryLink> : null
          }
        />
      </div>

      {items.length === 0 ? (
        <EmptyState
          title="No polls yet"
          description={
            canManage
              ? "Start with a date poll — its winning option becomes the party's confirmed date."
              : "The organizer has not created a poll yet."
          }
          action={
            canManage ? (
              <PrimaryLink href={`/parties/${id}/polls/new`}>Create a poll</PrimaryLink>
            ) : undefined
          }
        />
      ) : null}

      {needsVote.length > 0 ? (
        <section className="space-y-3" aria-labelledby="needs-vote-heading">
          <h2 id="needs-vote-heading" className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
            Waiting for your vote
          </h2>
          <ul className="space-y-3">{needsVote.map(renderPoll)}</ul>
        </section>
      ) : null}

      {voted.length > 0 ? (
        <section className="space-y-3" aria-labelledby="voted-heading">
          <h2 id="voted-heading" className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
            Open · you voted
          </h2>
          <ul className="space-y-3">{voted.map(renderPoll)}</ul>
        </section>
      ) : null}

      {completed.length > 0 ? (
        <section className="space-y-3" aria-labelledby="completed-heading">
          <h2 id="completed-heading" className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
            Completed
          </h2>
          <ul className="space-y-3">{completed.map(renderPoll)}</ul>
        </section>
      ) : null}

      {canManage ? (
        <Card>
          <h2 className="text-base font-semibold text-slate-900">How polls settle things</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
            <li>Closing a poll with a clear winner confirms it on the party.</li>
            <li>A date poll&apos;s winner becomes the confirmed date; a place poll&apos;s winner the confirmed place.</li>
            <li>{hasDatePoll ? "Reopen the date poll to reschedule." : "A party gets exactly one date poll."}</li>
            <li>A tie keeps the poll open until you pick the winner.</li>
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
