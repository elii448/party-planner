import type { Metadata } from "next";
import Link from "next/link";

import {
  Badge,
  Card,
  Notice,
  dangerButtonClass,
  secondaryButtonClass,
  smallButtonClass,
} from "@/components/ui";
import { isLeadOrganizer, type PartyRole } from "@/lib/enums";
import { roleLabel } from "@/lib/labels";
import {
  listPartyMembers,
  listPendingRequests,
  requirePartyManager,
} from "@/server/access";
import {
  approveMemberAction,
  declineMemberAction,
  setMemberRoleAction,
} from "@/server/actions/parties";
import { requireUser } from "@/server/auth";

export const metadata: Metadata = { title: "Members" };

type PageProps = { params: Promise<{ id: string }> };

export default async function MembersPage({ params }: PageProps) {
  const { id } = await params;
  const user = await requireUser(`/parties/${id}/members`);
  const access = await requirePartyManager(id, user.id);
  const isLead = isLeadOrganizer(access.membership.role as PartyRole);

  const [members, pending] = await Promise.all([
    listPartyMembers(id),
    listPendingRequests(id),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/parties/${id}`}
          className="text-sm font-medium text-slate-500 hover:text-slate-800"
        >
          ← {access.party.name}
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">Members</h1>
        <p className="mt-1 text-sm text-slate-600">
          {members.length} {members.length === 1 ? "member" : "members"}
          {pending.length > 0 ? ` · ${pending.length} waiting for approval` : ""}
        </p>
      </div>

      <Card>
        <h2 className="text-base font-semibold text-slate-900">Join requests</h2>
        {pending.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No pending requests.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {pending.map((request) => (
              <li key={request.membershipId} className="space-y-2 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm font-medium break-words text-slate-900">
                    {request.fullName}
                  </p>
                  <p className="text-xs break-words text-slate-500">@{request.username}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <form action={approveMemberAction}>
                    <input type="hidden" name="partyId" value={id} />
                    <input type="hidden" name="membershipId" value={request.membershipId} />
                    <button type="submit" className={smallButtonClass}>
                      Approve
                    </button>
                  </form>
                  <form action={declineMemberAction}>
                    <input type="hidden" name="partyId" value={id} />
                    <input type="hidden" name="membershipId" value={request.membershipId} />
                    <button type="submit" className={dangerButtonClass}>
                      Decline
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
        {!isLead ? (
          <div className="mt-3">
            <Notice title="Only the organizer changes roles">
              You can approve and decline requests; promoting co-organizers is up to the
              party&apos;s creator.
            </Notice>
          </div>
        ) : null}
      </Card>

      <Card>
        <h2 className="text-base font-semibold text-slate-900">Everyone</h2>
        <ul className="mt-2 divide-y divide-slate-100">
          {members.map((member) => {
            const isSelf = member.userId === user.id;
            const isCreator = member.role === "ORGANIZER";
            const canToggleRole = isLead && !isSelf && !isCreator;

            return (
              <li key={member.userId} className="space-y-2 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium break-words text-slate-900">
                      {member.fullName}
                      {isSelf ? <span className="ml-1 text-slate-400">(you)</span> : null}
                    </p>
                    <p className="text-xs break-words text-slate-500">@{member.username}</p>
                  </div>
                  <Badge
                    tone={
                      isCreator
                        ? "brand"
                        : member.role === "CO_ORGANIZER"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {roleLabel(member.role)}
                  </Badge>
                </div>

                {canToggleRole ? (
                  <form action={setMemberRoleAction}>
                    <input type="hidden" name="partyId" value={id} />
                    <input type="hidden" name="userId" value={member.userId} />
                    <input
                      type="hidden"
                      name="role"
                      value={member.role === "CO_ORGANIZER" ? "MEMBER" : "CO_ORGANIZER"}
                    />
                    <button
                      type="submit"
                      className={`${secondaryButtonClass} whitespace-nowrap`}
                    >
                      {member.role === "CO_ORGANIZER" ? "Make member" : "Make co-organizer"}
                    </button>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
