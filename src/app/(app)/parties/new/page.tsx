import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/ui";
import { requireUser } from "@/server/auth";

import { CreatePartyForm } from "./create-party-form";

export const metadata: Metadata = { title: "New party" };

export default async function NewPartyPage() {
  await requireUser("/parties/new");

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/parties"
          className="text-sm font-medium text-slate-500 hover:text-slate-800"
        >
          ← Back to parties
        </Link>
        <PageHeader
          title="New party"
          description="Name it, then set who can see it and how people join."
        />
      </div>

      <CreatePartyForm />
    </div>
  );
}
