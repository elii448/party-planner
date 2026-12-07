import type { Metadata } from "next";
import Link from "next/link";
import { format } from "date-fns";

import { SubmitButton } from "@/components/submit-button";
import { Card, EmptyState, Notice } from "@/components/ui";
import { canManageParty, type PartyRole } from "@/lib/enums";
import { listPartyMembers, requireActiveParty } from "@/server/access";
import { runDrawAction, unlockRouletteAction } from "@/server/actions/draw";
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
  const unlocked = access.party.rouletteUnlocked;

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
          Invite someone else first, unlock the roulette, then run the draw.
        </Notice>
      ) : null}

      {error === "roulette_locked" ? (
        <Notice tone="warning" title="The roulette is locked">
          Unlock it before running the draw.
        </Notice>
      ) : null}

      {canManage && members.length < 2 && error !== "min_members" ? (
        <Notice tone="warning" title="A draw needs at least two members">
          Invite someone else, then unlock the roulette and run the draw.
        </Notice>
      ) : null}

      {!draw ? (
        <EmptyState
          title={unlocked ? "Roulette unlocked" : "No draw yet"}
          description={
            canManage
              ? unlocked
                ? members.length >= 2
                  ? `Everyone is in. Run the draw when you are ready — it covers all ${members.length} ${members.length === 1 ? "member" : "members"} and locks again afterwards.`
                  : "The roulette is unlocked. Invite someone else first — a draw needs at least two members."
                : `The draw covers all ${members.length} ${members.length === 1 ? "member" : "members"} of this party. Unlock the roulette only when everyone has joined.`
              : unlocked
                ? "The organizer has unlocked the roulette and will run the draw once everyone has joined."
                : "The organizer will unlock the roulette and run the draw once everyone has joined."
          }
          action={
            canManage ? (
              unlocked ? (
                members.length >= 2 ? (
                  <form action={runDrawAction}>
                    <input type="hidden" name="partyId" value={id} />
                    <SubmitButton inline pendingLabel="Drawing…">
                      Run the draw
                    </SubmitButton>
                  </form>
                ) : undefined
              ) : members.length >= 2 ? (
                <form action={unlockRouletteAction}>
                  <input type="hidden" name="partyId" value={id} />
                  <SubmitButton inline pendingLabel="Unlocking…">
                    Unlock roulette
                  </SubmitButton>
                </form>
              ) : undefined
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
            <Notice title="You joined after this draw">
              {unlocked
                ? "The organizer has unlocked the roulette, so a new draw will include you."
                : "Ask the organizer to unlock the roulette and run it again so you get a name."}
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
              {canManage ? (
                <div className="flex items-baseline justify-between gap-3 py-2 last:pb-0">
                  <dt className="text-ink-subtle">Roulette</dt>
                  <dd className="font-medium text-ink">
                    {unlocked ? "Unlocked" : "Locked"}
                  </dd>
                </div>
              ) : null}
            </dl>

            {canManage ? (
              <div className="mt-4 border-t border-line-subtle pt-4">
                {unlocked ? (
                  <>
                    <Notice tone="warning" title="The roulette is unlocked">
                      Running a new draw replaces everyone&apos;s assignment, then locks
                      again.
                    </Notice>
                    {members.length >= 2 ? (
                      <form action={runDrawAction} className="mt-3">
                        <input type="hidden" name="partyId" value={id} />
                        <SubmitButton inline pendingLabel="Drawing…">
                          Run a new draw
                        </SubmitButton>
                      </form>
                    ) : null}
                  </>
                ) : (
                  <>
                    <p className="text-sm text-ink-muted">
                      The roulette is locked, so nobody can redraw by accident. Unlock it
                      when everyone has joined; a new draw then replaces everyone&apos;s
                      assignment.
                    </p>
                    <form action={unlockRouletteAction} className="mt-3">
                      <input type="hidden" name="partyId" value={id} />
                      <SubmitButton inline pendingLabel="Unlocking…">
                        Unlock roulette
                      </SubmitButton>
                    </form>
                  </>
                )}
              </div>
            ) : null}
          </Card>
        </>
      )}
    </div>
  );
}
