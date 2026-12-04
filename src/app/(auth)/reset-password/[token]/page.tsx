import type { Metadata } from "next";
import Link from "next/link";

import { isResetTokenUsable } from "@/server/password-reset";

import { ResetPasswordForm } from "./reset-password-form";

export const metadata: Metadata = { title: "Choose a new password" };

/**
 * Also reachable while signed in: the reset revokes every session, so a
 * signed-in visitor finishing here is signed out on purpose.
 */
export default async function ResetPasswordPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const usable = await isResetTokenUsable(token);

  if (!usable) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            This reset link is not valid.
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            It may have expired, or already been used.
          </p>
        </div>

        <p className="text-center text-sm text-ink-muted">
          <Link
            href="/forgot-password"
            className="font-semibold text-brand-text underline-offset-2 hover:underline"
          >
            Request a new link
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">
          Choose a new password
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Finishing here signs you out on every device.
        </p>
      </div>

      <ResetPasswordForm token={token} />
    </div>
  );
}
