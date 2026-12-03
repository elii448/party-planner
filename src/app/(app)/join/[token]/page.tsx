import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { SecondaryLink } from "@/components/link-button";
import { SubmitButton } from "@/components/submit-button";
import { Badge, Card, DefinitionRow } from "@/components/ui";
import { findPartyByInviteToken, getPartyMembership } from "@/server/access";
import { joinByInviteAction } from "@/server/actions/parties";
import { requireUser } from "@/server/auth";

export const metadata: Metadata = { title: "Invitation" };

type PageProps = { params: Promise<{ token: string }> };

export default async function JoinPage({ params }: PageProps) {
  const { token } = await params;
  const user = await requireUser(`/join/${token}`);
  const party = await findPartyByInviteToken(token);
  if (!party) notFound();

  const membership = await getPartyMembership(party.id, user.id);
  if (membership?.status === "ACTIVE") {
    redirect(`/parties/${party.id}`);
  }

  const needsApproval =
    membership?.status === "PENDING" ||
    (party.visibility === "PUBLIC" && party.joinPolicy === "APPROVAL");

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-indigo-600">You are invited</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
          {party.name}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Hosted by {party.organizer.fullName}
        </p>
      </div>

      <Card>
        <dl className="divide-y divide-slate-100">
          <DefinitionRow label="Type">
            <Badge tone={party.visibility === "PUBLIC" ? "brand" : "neutral"}>
              {party.visibility === "PUBLIC" ? "Public" : "Private"}
            </Badge>
          </DefinitionRow>
          {party.visibility === "PUBLIC" ? (
            <DefinitionRow label="Joining">
              {party.joinPolicy === "APPROVAL" ? "Approval required" : "Open join"}
            </DefinitionRow>
          ) : null}
        </dl>

        {party.details ? (
          <p className="mt-4 text-sm whitespace-pre-line text-slate-700">{party.details}</p>
        ) : null}
      </Card>

      {membership?.status === "PENDING" ? (
        <Card>
          <p className="text-sm text-slate-700">
            Your request is already waiting for the organizer to approve it.
          </p>
          <div className="mt-4">
            <SecondaryLink href={`/parties/${party.id}`}>See request status</SecondaryLink>
          </div>
        </Card>
      ) : (
        <form action={joinByInviteAction} className="space-y-3">
          <input type="hidden" name="token" value={token} />
          <SubmitButton pendingLabel="Joining…">
            {needsApproval ? "Request to join" : "Join party"}
          </SubmitButton>
          <p className="text-center text-sm text-slate-500">
            {needsApproval
              ? "An organizer approves each request."
              : "You can leave later — for now, joining is permanent."}
          </p>
        </form>
      )}
    </div>
  );
}
