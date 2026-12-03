import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { InviteLink } from "@/components/invite-link";
import { SecondaryLink } from "@/components/link-button";
import {
  Badge,
  Card,
  DefinitionRow,
  Notice,
  iconButtonClass,
  smallButtonClass,
} from "@/components/ui";
import { canManageParty, isLeadOrganizer, type PartyRole } from "@/lib/enums";
import { formatPartyDate } from "@/lib/format";
import { roleLabel } from "@/lib/labels";
import {
  getPartyMembership,
  listPartyMembers,
  listPendingRequests,
} from "@/server/access";
import { requireUser } from "@/server/auth";
import { findDatePoll, findOpenPlacePoll } from "@/server/polls";

export const metadata: Metadata = { title: "Party" };

function PencilIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

type PageProps = { params: Promise<{ id: string }> };

export default async function PartyPage({ params }: PageProps) {
  const { id } = await params;
  const user = await requireUser(`/parties/${id}`);
  const membership = await getPartyMembership(id, user.id);
  if (!membership) notFound();

  const party = membership.party;

  if (membership.status !== "ACTIVE") {
    return (
      <div className="space-y-6">
        <Link href="/parties" className="text-sm font-medium text-slate-500 hover:text-slate-800">
          ← All parties
        </Link>
        <Card>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{party.name}</h1>
          <p className="mt-1 text-sm text-slate-600">
            Hosted by {party.organizer.fullName}
          </p>
          <div className="mt-4">
            <Notice tone="warning" title="Your request is waiting for approval">
              An organizer has to approve you before you can see the party. Ask them in
              your group chat — this app has no reminders yet.
            </Notice>
          </div>
        </Card>
      </div>
    );
  }

  const role = membership.role as PartyRole;
  const canManage = canManageParty(role);
  const isLead = isLeadOrganizer(role);

  const [members, pending, datePoll, openPlacePoll] = await Promise.all([
    listPartyMembers(id),
    canManage ? listPendingRequests(id) : Promise.resolve([]),
    canManage ? findDatePoll(id) : Promise.resolve(null),
    canManage ? findOpenPlacePoll(id) : Promise.resolve(null),
  ]);

  const date = formatPartyDate(party.confirmedDate);

  const datePollPath = datePoll
    ? `/parties/${id}/polls/${datePoll.id}`
    : `/parties/${id}/polls/new?type=DATE`;
  const placePollPath = openPlacePoll
    ? `/parties/${id}/polls/${openPlacePoll.id}`
    : `/parties/${id}/polls/new?type=PLACE`;

  const dateAction = !canManage ? null : date ? (
    <Link
      href={datePollPath}
      aria-label="Change date"
      title="Change date"
      className={iconButtonClass}
    >
      <PencilIcon className="h-4 w-4" />
    </Link>
  ) : datePoll ? (
    <Link href={datePollPath} className={smallButtonClass}>
      Create date poll
    </Link>
  ) : (
    <Link href={datePollPath} className={smallButtonClass}>
      Create date poll
    </Link>
  );

  const placeAction = !canManage ? null : party.confirmedPlace ? (
    <Link
      href={placePollPath}
      aria-label="Change place"
      title="Change place"
      className={iconButtonClass}
    >
      <PencilIcon className="h-4 w-4" />
    </Link>
  ) : openPlacePoll ? (
    <Link href={placePollPath} className={smallButtonClass}>
      View place poll
    </Link>
  ) : (
    <Link href={placePollPath} className={smallButtonClass}>
      Create place poll
    </Link>
  );

  return (
    <div className="space-y-6">
      <div>
        <Link href="/parties" className="text-sm font-medium text-slate-500 hover:text-slate-800">
          ← All parties
        </Link>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{party.name}</h1>
          <Badge tone={party.visibility === "PUBLIC" ? "brand" : "neutral"}>
            {party.visibility === "PUBLIC" ? "Public" : "Private"}
          </Badge>
          {party.visibility === "PUBLIC" ? (
            <Badge tone={party.joinPolicy === "APPROVAL" ? "warning" : "success"}>
              {party.joinPolicy === "APPROVAL" ? "Approval required" : "Open join"}
            </Badge>
          ) : null}
          {role === "CO_ORGANIZER" ? <Badge tone="warning">Co-organizer</Badge> : null}
        </div>

        <p className="mt-1 text-sm text-slate-600">
          Organized by {party.organizer.fullName} · {members.length}{" "}
          {members.length === 1 ? "member" : "members"}
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <SecondaryLink href={`/parties/${id}/polls`}>Polls</SecondaryLink>
          <SecondaryLink href={`/parties/${id}/roulette`}>Roulette</SecondaryLink>
          {canManage ? (
            <SecondaryLink href={`/parties/${id}/members`}>
              Members
              {pending.length > 0 ? (
                <span className="ml-1 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700">
                  {pending.length} waiting
                </span>
              ) : null}
            </SecondaryLink>
          ) : null}
          {isLead ? (
            <SecondaryLink href={`/parties/${id}/settings`}>Settings</SecondaryLink>
          ) : null}
        </div>
      </div>

      <Card>
        <h2 className="text-base font-semibold text-slate-900">Confirmed details</h2>
        <dl className="mt-2 divide-y divide-slate-100">
          <DefinitionRow label="Date">
            <span className="inline-flex max-w-full flex-wrap items-center justify-end gap-2">
              {date ? (
                <span className="break-words">{date}</span>
              ) : canManage ? null : (
                <span className="font-normal text-slate-500">Not settled yet</span>
              )}
              {dateAction}
            </span>
          </DefinitionRow>
          <DefinitionRow label="Place">
            <span className="inline-flex max-w-full flex-wrap items-center justify-end gap-2">
              {party.confirmedPlace ? (
                <span className="break-words">{party.confirmedPlace}</span>
              ) : canManage ? null : (
                <span className="font-normal text-slate-500">Not settled yet</span>
              )}
              {placeAction}
            </span>
          </DefinitionRow>
        </dl>
      </Card>

      <Card>
        <h2 className="text-base font-semibold text-slate-900">Party details</h2>
        {party.details ? (
          <p className="mt-2 text-sm whitespace-pre-line text-slate-700">{party.details}</p>
        ) : (
          <p className="mt-2 text-sm text-slate-500">
            No details yet.
            {isLead ? " Add them from Settings." : ""}
          </p>
        )}
      </Card>

      {canManage ? (
        <Card>
          <h2 className="text-base font-semibold text-slate-900">Invite people</h2>
          <p className="mt-1 mb-4 text-sm text-slate-600">
            {party.visibility === "PRIVATE"
              ? "This party is private: the link is the only way in."
              : "This link respects the party's join policy."}
          </p>
          <InviteLink token={party.inviteToken} />
        </Card>
      ) : null}

      <Card>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">Members</h2>
          {canManage ? (
            <Link
              href={`/parties/${id}/members`}
              className="text-sm font-medium text-indigo-600 hover:underline"
            >
              Manage
            </Link>
          ) : null}
        </div>

        <ul className="mt-2 divide-y divide-slate-100">
          {members.map((member) => (
            <li key={member.userId} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">
                  {member.fullName}
                  {member.userId === user.id ? (
                    <span className="ml-1 text-slate-400">(you)</span>
                  ) : null}
                </p>
                <p className="truncate text-xs text-slate-500">@{member.username}</p>
              </div>
              <Badge tone={member.role === "MEMBER" ? "neutral" : "warning"}>
                {roleLabel(member.role)}
              </Badge>
            </li>
          ))}
        </ul>

        {pending.length > 0 ? (
          <div className="mt-3">
            <Notice tone="warning" title={`${pending.length} join request${pending.length === 1 ? "" : "s"} waiting`}>
              <Link
                href={`/parties/${id}/members`}
                className="font-medium underline underline-offset-2"
              >
                Review them
              </Link>
            </Notice>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
