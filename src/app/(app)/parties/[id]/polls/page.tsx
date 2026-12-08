import type { Metadata } from "next";
import Link from "next/link";

import { PrimaryLink } from "@/components/link-button";
import { LinkPending } from "@/components/link-pending";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { canManageParty, type PartyRole } from "@/lib/enums";
import { pollTitle } from "@/lib/labels";
import { requireActiveParty } from "@/server/access";
import { requireUser } from "@/server/auth";
import { findDatePoll, findUserVote, listPolls, summarizePoll } from "@/server/polls";

export const metadata: Metadata = { title: "Polls" };

type PageProps = { params: Promise<{ id: string }> };

export default async function PollsPage({ params }: PageProps) {
  const { id } = await params;
  const user = await requireUser(`/parties/${id}/polls`);
  const access = await requireActiveParty(id, user.id);
  const canManage = canManageParty(access.membership.role as PartyRole);

  const [polls, datePoll] = await Promise.all([listPolls(id, "OPEN"), findDatePoll(id)]);
  const items = polls.map((poll) => ({
    poll,
    summary: summarizePoll(poll),
    myVote: findUserVote(poll, user.id),
  }));

  const needsVote = items.filter((item) => !item.myVote);
  const voted = items.filter((item) => item.myVote);

  const hasDatePoll = Boolean(datePoll);

  function renderPoll(item: (typeof items)[number]) {
    const { poll, summary, myVote } = item;
    return (
      <li key={poll.id}>
        <Link
          href={`/parties/${id}/polls/${poll.id}`}
          className="relative block rounded-2xl border border-line bg-surface p-4 shadow-xs transition hover:border-brand-soft-line hover:shadow-sm"
        >
          <LinkPending />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-semibold text-ink">
                {pollTitle(poll.type, poll.topic, poll.round)}
              </p>
              <p className="mt-0.5 text-sm text-ink-subtle">
                {summary.options.length} options
                {canManage
                  ? ` · ${summary.totalVotes} ${summary.totalVotes === 1 ? "vote" : "votes"}`
                  : ""}
              </p>
            </div>
            <Badge tone="success">Open</Badge>
          </div>
          {myVote ? (
            <p className="mt-2 text-sm text-ink-muted">You voted.</p>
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
          className="text-sm font-medium text-ink-subtle hover:text-ink"
        >
          ← {access.party.name}
        </Link>
        <PageHeader
          title="Polls"
          description="Active polls only. Settled polls and their change controls live on the party page."
          action={
            canManage ? <PrimaryLink href={`/parties/${id}/polls/new`}>New poll</PrimaryLink> : null
          }
        />
      </div>

      {items.length === 0 ? (
        <EmptyState
          title="No active polls"
          description={
            canManage
              ? "Settle the date or place from the party page, or create another poll here."
              : "Nothing is being decided right now."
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
          <h2 id="needs-vote-heading" className="text-sm font-semibold tracking-wide text-ink-subtle uppercase">
            Waiting for your vote
          </h2>
          <ul className="space-y-3">{needsVote.map(renderPoll)}</ul>
        </section>
      ) : null}

      {voted.length > 0 ? (
        <section className="space-y-3" aria-labelledby="voted-heading">
          <h2 id="voted-heading" className="text-sm font-semibold tracking-wide text-ink-subtle uppercase">
            Open · you voted
          </h2>
          <ul className="space-y-3">{voted.map(renderPoll)}</ul>
        </section>
      ) : null}

      {canManage ? (
        <Card>
          <h2 className="text-base font-semibold text-ink">How polls settle things</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-muted">
            <li>Closing a poll with a clear winner confirms it on the party.</li>
            <li>A date poll&apos;s winner becomes the confirmed date; a place poll&apos;s winner the confirmed place.</li>
            <li>
              {hasDatePoll
                ? "Change a confirmed date from the party page to reopen its poll."
                : "A party gets exactly one date poll."}
            </li>
            <li>A tie keeps the poll open until you pick the winner.</li>
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
