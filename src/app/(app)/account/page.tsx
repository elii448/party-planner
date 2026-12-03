import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/ui";
import { getCurrentUser } from "@/server/auth";

import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=%2Faccount");

  return (
    <div className="space-y-6">
      <PageHeader title="Account" description="Your profile and password." />

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <dl className="divide-y divide-slate-100">
          <div className="flex items-baseline justify-between gap-4 py-3 first:pt-0">
            <dt className="text-sm text-slate-500">Name</dt>
            <dd className="text-sm font-medium text-slate-900">{user.fullName}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-3 last:pb-0">
            <dt className="text-sm text-slate-500">Username</dt>
            <dd className="text-sm font-medium text-slate-900">@{user.username}</dd>
          </div>
        </dl>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <h2 className="text-base font-semibold text-slate-900">Change password</h2>
        <p className="mt-1 mb-5 text-sm text-slate-600">
          Changing your password signs you out everywhere else.
        </p>
        <PasswordForm />
      </section>
    </div>
  );
}
