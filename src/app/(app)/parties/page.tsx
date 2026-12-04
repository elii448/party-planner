import type { Metadata } from "next";
import Link from "next/link";

import { PrimaryLink } from "@/components/link-button";
import { TourTrigger } from "@/components/tour";
import { Badge, EmptyState, PageHeader, secondaryButtonClass } from "@/components/ui";
import { formatPartyDate } from "@/lib/format";
import { listMyParties, listPublicParties } from "@/server/access";
import { requestToJoinAction } from "@/server/actions/parties";
import { requireUser } from "@/server/auth";

export const metadata: Metadata = { title: "Parties" };

export default async function PartiesPage() {
  const user = await requireUser("/parties");
  const [myParties, publicParties] = await Promise.all([
    listMyParties(user.id),
    listPublicParties(user.id),
  ]);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Parties"
        description="Your parties, plus public parties you can join."
        action={
          <PrimaryLink href="/parties/new" className="shrink-0 whitespace-nowrap">
            New party
          </PrimaryLink>
        }
      />

      <div className="flex justify-end">
        <TourTrigger />
      </div>

      <section className="space-y-3" aria-labelledby="my-parties-heading">
        <h2
          id="my-parties-heading"
          className="text-sm font-semibold tracking-wide text-ink-subtle uppercase"
        >
          Your parties
        </h2>

        {myParties.length === 0 ? (
          <EmptyState
            title="No parties yet"
            description="Create one to settle the date and place with your group."
            action={<PrimaryLink href="/parties/new">Create a party</PrimaryLink>}
          />
        ) : (
          <ul className="space-y-3">
            {myParties.map((party) => {
              const date = formatPartyDate(party.confirmedDate);
              return (
                <li key={party.id}>
                  <Link
                    href={`/parties/${party.id}`}
                    className="block rounded-2xl border border-line bg-surface p-4 shadow-xs transition hover:border-brand-soft-line hover:shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">{party.name}</p>
                        <p className="mt-0.5 text-sm text-ink-subtle">
                          Organized by {party.organizerName} · {party.activeMemberCount}{" "}
                          {party.activeMemberCount === 1 ? "member" : "members"}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <Badge tone={party.visibility === "PUBLIC" ? "brand" : "neutral"}>
                          {party.visibility === "PUBLIC" ? "Public" : "Private"}
                        </Badge>
                        {party.membershipRole === "CO_ORGANIZER" ? (
                          <Badge tone="warning">Co-organizer</Badge>
                        ) : null}
                        {party.pendingRequestCount > 0 ? (
                          <Badge tone="danger">
                            {party.pendingRequestCount}{" "}
                            {party.pendingRequestCount === 1 ? "request" : "requests"}
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                    <dl className="mt-3 grid gap-1 text-sm text-ink-muted">
                      <div className="flex gap-2">
                        <dt className="text-ink-subtle">Date</dt>
                        <dd className={date ? "font-medium text-ink" : ""}>
                          {date ?? "Not confirmed"}
                        </dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className="text-ink-subtle">Place</dt>
                        <dd
                          className={party.confirmedPlace ? "font-medium text-ink" : ""}
                        >
                          {party.confirmedPlace ?? "Not confirmed"}
                        </dd>
                      </div>
                    </dl>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="public-parties-heading">
        <h2
          id="public-parties-heading"
          className="text-sm font-semibold tracking-wide text-ink-subtle uppercase"
        >
          Public parties
        </h2>

        {publicParties.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line-strong bg-surface/60 px-4 py-6 text-center text-sm text-ink-muted">
            No public parties to join right now.
          </p>
        ) : (
          <ul className="space-y-3">
            {publicParties.map((party) => {
              const date = formatPartyDate(party.confirmedDate);
              return (
                <li
                  key={party.id}
                  className="rounded-2xl border border-line bg-surface p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{party.name}</p>
                      <p className="mt-0.5 text-sm text-ink-subtle">
                        Hosted by {party.organizerName} · {party.activeMemberCount}{" "}
                        {party.activeMemberCount === 1 ? "member" : "members"}
                      </p>
                    </div>
                    <Badge tone={party.joinPolicy === "APPROVAL" ? "warning" : "success"}>
                      {party.joinPolicy === "APPROVAL" ? "Approval required" : "Open join"}
                    </Badge>
                  </div>

                  <dl className="mt-3 grid gap-1 text-sm text-ink-muted">
                    <div className="flex gap-2">
                      <dt className="text-ink-subtle">Date</dt>
                      <dd className={date ? "font-medium text-ink" : ""}>
                        {date ?? "Not confirmed"}
                      </dd>
                    </div>
                    <div className="flex gap-2">
                      <dt className="text-ink-subtle">Place</dt>
                      <dd
                        className={party.confirmedPlace ? "font-medium text-ink" : ""}
                      >
                        {party.confirmedPlace ?? "Not confirmed"}
                      </dd>
                    </div>
                  </dl>

                  <form action={requestToJoinAction} className="mt-3">
                    <input type="hidden" name="partyId" value={party.id} />
                    <button type="submit" className={secondaryButtonClass}>
                      {party.joinPolicy === "APPROVAL" ? "Request to join" : "Join party"}
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
