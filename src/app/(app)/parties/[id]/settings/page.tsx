import type { Metadata } from "next";
import Link from "next/link";

import { requirePartyLead } from "@/server/access";
import { requireUser } from "@/server/auth";

import { PartySettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Party settings" };

type PageProps = { params: Promise<{ id: string }> };

export default async function PartySettingsPage({ params }: PageProps) {
  const { id } = await params;
  const user = await requireUser(`/parties/${id}/settings`);
  const access = await requirePartyLead(id, user.id);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/parties/${id}`}
          className="text-sm font-medium text-slate-500 hover:text-slate-800"
        >
          ← {access.party.name}
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
          Party settings
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Only you (the organizer) can change these.
        </p>
      </div>

      <PartySettingsForm
        partyId={access.party.id}
        name={access.party.name}
        details={access.party.details ?? ""}
        visibility={access.party.visibility}
        joinPolicy={access.party.joinPolicy}
      />
    </div>
  );
}
