import type { Metadata } from "next";
import Link from "next/link";
import { format } from "date-fns";

import { SubmitButton } from "@/components/submit-button";
import { Card, EmptyState, Notice } from "@/components/ui";
import { canManageParty, type PartyRole } from "@/lib/enums";
import { listPartyMembers, requireActiveParty } from "@/server/access";
import { runDrawAction } from "@/server/actions/draw";
import { requireUser } from "@/server/auth";
import { getDrawSummary, getMyAssignment } from "@/server/draw";

export const metadata: Metadata = { title: "Roulette" };

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
};

export default async function RoulettePage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const { error } = await searchParams;

  const user = await requireUser(`/parties/${id}/roulette`);
  const access = await requireActiveParty(id, user.id);
  const canManage = canManageParty(access.membership.role as PartyRole);

  const [members, draw, myAssignment] = await Promise.all([
    listPartyMembers(id),
    getDrawSummary(id),
    getMyAssignment(id, user.id),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/parties/${id}`}
          className="text-sm font-medium text-ink-subtle hover:text-ink"
        >
          ← {access.party.name}
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">Roulette</h1>
        <p className="mt-1 text-sm text-ink-muted">
          The exchange-gift draw for this party.
        </p>
      </div>

      {error === "min_members" ? (
        <Notice tone="warning" title="A draw needs at least two members">
          Invite someone else first, then run the draw.
        </Notice>
      ) : null}

      {!draw ? (
        <EmptyState
          title="No draw yet"
          description={
            canManage
              ? `The draw covers all ${members.length} ${members.length === 1 ? "member" : "members"} of this party.`
              : "The organizer has not run the draw yet."
          }
          action={
            canManage && members.length >= 2 ? (
              <form action={runDrawAction}>
                <input type="hidden" name="partyId" value={id} />
                <SubmitButton inline pendingLabel="Drawing…">
                  Run the draw
                </SubmitButton>
              </form>
            ) : undefined
          }
        />
      ) : (
        <>
          {myAssignment ? (
            <Card tone="brand">
              <p className="text-sm font-semibold text-brand-text">
                You are buying a gift for
              </p>
              <p className="mt-1 text-2xl font-bold text-brand-text">
                {myAssignment.receiverName}
              </p>
              <p className="text-sm text-brand-text">@{myAssignment.receiverUsername}</p>
              <p className="mt-3 text-sm text-brand-text">
                Keep it to yourself — nobody else can see this.
              </p>
            </Card>
          ) : (
            <Notice title="You are not part of this draw">
              You joined after the draw was run. Ask the organizer to run it again.
            </Notice>
          )}

          <Card>
            <h2 className="text-base font-semibold text-ink">Draw status</h2>
            <dl className="mt-2 divide-y divide-line-subtle text-sm">
              <div className="flex items-baseline justify-between gap-3 py-2 first:pt-0">
                <dt className="text-ink-subtle">Drawn</dt>
                <dd className="font-medium text-ink">
                  {format(draw.createdAt, "d MMM yyyy")}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3 py-2">
                <dt className="text-ink-subtle">Run by</dt>
                <dd className="font-medium text-ink">{draw.createdBy.fullName}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3 py-2 last:pb-0">
                <dt className="text-ink-subtle">Participants</dt>
                <dd className="font-medium text-ink">
                  {draw._count.assignments}
                </dd>
              </div>
            </dl>

            {canManage ? (
              <div className="mt-4 border-t border-line-subtle pt-4">
                <p className="text-sm text-ink-muted">
                  Running the draw again gives everyone a new name and replaces the
                  current assignment.
                </p>
                <form action={runDrawAction} className="mt-3">
                  <input type="hidden" name="partyId" value={id} />
                  <SubmitButton inline pendingLabel="Drawing…">
                    Run a new draw
                  </SubmitButton>
                </form>
              </div>
            ) : null}
          </Card>
        </>
      )}
    </div>
  );
}
