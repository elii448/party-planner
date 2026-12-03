import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SubmitButton } from "@/components/submit-button";
import {
  Badge,
  Card,
  Notice,
  cn,
  smallButtonClass,
} from "@/components/ui";
import { canManageParty, type PartyRole } from "@/lib/enums";
import { optionLabel, pollTitle } from "@/lib/labels";
import { requireActiveParty } from "@/server/access";
import {
  castVoteAction,
  closePollAction,
  confirmOptionAction,
  reopenDatePollAction,
} from "@/server/actions/polls";
import { requireUser } from "@/server/auth";
import { findUserVote, getPoll, summarizePoll } from "@/server/polls";

import { AddOptionForm } from "./add-option-form";

export const metadata: Metadata = { title: "Poll" };

type PageProps = {
  params: Promise<{ id: string; pollId: string }>;
  searchParams: Promise<{ error?: string }>;
};

export default async function PollPage({ params, searchParams }: PageProps) {
  const { id, pollId } = await params;
  const { error } = await searchParams;

  const user = await requireUser(`/parties/${id}/polls/${pollId}`);
  const access = await requireActiveParty(id, user.id);
  const poll = await getPoll(id, pollId);
  if (!poll) notFound();

  const canManage = canManageParty(access.membership.role as PartyRole);
  const summary = summarizePoll(poll);
  const myVote = findUserVote(poll, user.id);
  const isOpen = poll.status === "OPEN";
  const showCounts = !isOpen || canManage;

  const title = pollTitle(poll.type, poll.topic, poll.round);
  const winner = summary.options.find((option) => option.id === poll.confirmedOptionId);
  const leading = summary.options.filter((option) =>
    summary.leadingOptionIds.includes(option.id),
  );
  const myVoteOption = summary.options.find((option) => option.id === myVote);
  const isCurrentConfirmation =
    Boolean(winner) &&
    (poll.type === "DATE"
      ? access.party.confirmedDate === winner?.label
      : poll.type === "PLACE"
        ? access.party.confirmedPlace === winner?.label
        : false);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/parties/${id}/polls`}
          className="text-sm font-medium text-slate-500 hover:text-slate-800"
        >
          ← Polls
        </Link>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
          <Badge tone={isOpen ? "success" : "neutral"}>
            {isOpen ? "Open" : "Closed"}
          </Badge>
          <Badge tone="brand">
            {poll.type === "DATE" ? "Date" : poll.type === "PLACE" ? "Place" : "Other"}
          </Badge>
        </div>

        <p className="mt-1 text-sm text-slate-600">
          {summary.totalVotes === 0
            ? "No votes yet"
            : `${summary.totalVotes} ${summary.totalVotes === 1 ? "vote" : "votes"}`}
        </p>
      </div>

      {!isOpen ? (
        <Card className="border-emerald-200 bg-emerald-50">
          <p className="text-sm font-semibold text-emerald-800">Winner</p>
          <p className="mt-1 text-lg font-bold text-emerald-900">
            {winner ? optionLabel(poll.type, winner.label) : "No winner recorded"}
          </p>
          {poll.type === "DATE" && isCurrentConfirmation ? (
            <p className="mt-1 text-sm text-emerald-800">
              This is the party&apos;s confirmed date.
            </p>
          ) : null}
          {poll.type === "PLACE" && isCurrentConfirmation ? (
            <p className="mt-1 text-sm text-emerald-800">
              This is the party&apos;s confirmed place.
            </p>
          ) : null}
          {winner && poll.type !== "OTHER" && !isCurrentConfirmation ? (
            <p className="mt-1 text-sm text-emerald-800">
              A later poll has since replaced this winner.
            </p>
          ) : null}
        </Card>
      ) : null}

      {error === "no_votes" ? (
        <Notice tone="warning" title="Nothing to confirm yet">
          At least one member has to vote before the poll can be closed.
        </Notice>
      ) : null}

      {isOpen ? (
        <Card>
          <h2 className="text-base font-semibold text-slate-900">
            {myVote ? "Change your vote" : "Cast your vote"}
          </h2>
          <form action={castVoteAction} className="mt-3 space-y-3">
            <input type="hidden" name="partyId" value={id} />
            <input type="hidden" name="pollId" value={poll.id} />

            <fieldset>
              <legend className="sr-only">Poll options</legend>
              <div className="space-y-2">
                {summary.options.map((option) => (
                  <label
                    key={option.id}
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-3 transition",
                      myVote === option.id
                        ? "border-indigo-500 ring-2 ring-indigo-100"
                        : "border-slate-200",
                    )}
                  >
                    <input
                      type="radio"
                      name="optionId"
                      value={option.id}
                      required
                      defaultChecked={myVote === option.id}
                      className="mt-1 h-4 w-4 accent-indigo-600"
                    />
                    <span className="text-sm font-medium text-slate-900">
                      {optionLabel(poll.type, option.label)}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <SubmitButton pendingLabel="Saving vote…">
              {myVote ? "Update vote" : "Save vote"}
            </SubmitButton>
          </form>

          {myVoteOption ? (
            <p className="mt-3 text-sm text-slate-600">
              You voted for {optionLabel(poll.type, myVoteOption.label)}. You can change it
              until the poll closes.
            </p>
          ) : null}
        </Card>
      ) : null}

      {showCounts ? (
        <Card>
          <h2 className="text-base font-semibold text-slate-900">
            {isOpen ? "Live results (organizers only)" : "Results"}
          </h2>
          <ul className="mt-3 space-y-3">
            {summary.options.map((option) => {
              const isWinner = option.id === poll.confirmedOptionId;
              const percent =
                summary.totalVotes > 0
                  ? Math.round((option.count / summary.totalVotes) * 100)
                  : 0;
              return (
                <li key={option.id}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span
                      className={cn(
                        "font-medium",
                        isWinner ? "text-emerald-700" : "text-slate-800",
                      )}
                    >
                      {optionLabel(poll.type, option.label)}
                      {isWinner ? " · winner" : ""}
                    </span>
                    <span className="shrink-0 text-slate-500">
                      {option.count} {option.count === 1 ? "vote" : "votes"} · {percent}%
                    </span>
                  </div>
                  <div
                    className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100"
                    role="img"
                    aria-label={`${percent}% of votes`}
                  >
                    <div
                      className={cn(
                        "h-full rounded-full",
                        isWinner ? "bg-emerald-500" : "bg-indigo-500",
                      )}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  {canManage && option.voterNames.length > 0 ? (
                    <p className="mt-1 text-xs text-slate-500">
                      {option.voterNames.join(", ")}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      {canManage && isOpen ? (
        <Card>
          <h2 className="text-base font-semibold text-slate-900">Organizer controls</h2>

          {summary.totalVotes === 0 ? (
            <p className="mt-2 text-sm text-slate-600">
              No votes yet — members need to vote before there is a winner to confirm.
            </p>
          ) : summary.isTie ? (
            <>
              <div className="mt-2">
                <Notice tone="warning" title="It's a tie">
                  Pick which tied option wins. That confirms it on the party.
                </Notice>
              </div>
              <ul className="mt-3 space-y-2">
                {leading.map((option) => (
                  <li key={option.id}>
                    <form
                      action={confirmOptionAction}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3"
                    >
                      <input type="hidden" name="partyId" value={id} />
                      <input type="hidden" name="pollId" value={poll.id} />
                      <input type="hidden" name="optionId" value={option.id} />
                      <span className="text-sm font-medium text-amber-900">
                        {optionLabel(poll.type, option.label)} · {option.count}{" "}
                        {option.count === 1 ? "vote" : "votes"}
                      </span>
                      <button type="submit" className={smallButtonClass}>
                        Pick this
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <form action={closePollAction} className="mt-3">
              <input type="hidden" name="partyId" value={id} />
              <input type="hidden" name="pollId" value={poll.id} />
              <button type="submit" className={smallButtonClass}>
                Close poll and confirm winner
              </button>
            </form>
          )}

          <AddOptionForm partyId={id} pollId={poll.id} isDate={poll.type === "DATE"} />
        </Card>
      ) : null}

      {canManage && !isOpen && poll.type === "DATE" ? (
        <Card>
          <h2 className="text-base font-semibold text-slate-900">Reschedule</h2>
          <p className="mt-1 text-sm text-slate-600">
            Reopening this poll unpins the confirmed date and clears every vote so
            members can vote again. The new winner is confirmed when you close it.
          </p>
          <form action={reopenDatePollAction} className="mt-3">
            <input type="hidden" name="partyId" value={id} />
            <input type="hidden" name="pollId" value={poll.id} />
            <button type="submit" className={smallButtonClass}>
              Reopen date poll
            </button>
          </form>
        </Card>
      ) : null}

      {!canManage && isOpen ? (
        <p className="text-sm text-slate-500">
          Results stay hidden until the organizer closes the poll.
        </p>
      ) : null}
    </div>
  );
}
