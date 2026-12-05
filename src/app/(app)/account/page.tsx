import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { TourTrigger } from "@/components/tour";
import { PageHeader } from "@/components/ui";
import { getCurrentUser } from "@/server/auth";

import { IdentityForm } from "./identity-form";
import { NameForm } from "./name-form";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=%2Faccount");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Account"
        description="Your profile, sign-in details, and password."
      />

      <section className="rounded-2xl border border-line bg-surface p-4 shadow-xs sm:p-5">
        <dl className="divide-y divide-line-subtle">
          <div className="flex items-baseline justify-between gap-4 py-3 first:pt-0">
            <dt className="text-sm text-ink-subtle">Name</dt>
            <dd className="text-sm font-medium text-ink">{user.fullName}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-3">
            <dt className="text-sm text-ink-subtle">Username</dt>
            <dd className="text-sm font-medium text-ink">@{user.username}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-3 last:pb-0">
            <dt className="text-sm text-ink-subtle">Email</dt>
            <dd className="text-sm font-medium text-ink">{user.email ?? "Not set"}</dd>
          </div>
        </dl>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4 shadow-xs sm:p-5">
        <h2 className="text-base font-semibold text-ink">Your name</h2>
        <p className="mt-1 mb-5 text-sm text-ink-muted">
          This is what other party members see.
        </p>
        <NameForm fullName={user.fullName} />
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4 shadow-xs sm:p-5">
        <h2 className="text-base font-semibold text-ink">Sign-in details</h2>
        <p className="mt-1 mb-5 text-sm text-ink-muted">
          Your username is what you sign in with. Your email is only used to reset your
          password.
        </p>
        <IdentityForm username={user.username} email={user.email} />
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4 shadow-xs sm:p-5">
        <h2 className="text-base font-semibold text-ink">Change password</h2>
        <p className="mt-1 mb-5 text-sm text-ink-muted">
          Changing your password signs you out everywhere else.
        </p>
        <PasswordForm />
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4 shadow-xs sm:p-5">
        <h2 className="text-base font-semibold text-ink">Tour</h2>
        <p className="mt-1 mb-4 text-sm text-ink-muted">
          Reopen the walkthrough of the app — it picks up where you stopped.
        </p>
        <TourTrigger />
      </section>
    </div>
  );
}
