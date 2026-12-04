import type { Metadata } from "next";
import Link from "next/link";

import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = { title: "Forgot password" };

/**
 * Deliberately does not bounce a signed-in visitor: reset links are usually
 * opened on a different device, and a signed-in user may still want to reset.
 */
export default function ForgotPasswordPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">Forgot password</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Enter the email on your account and we will send a link to choose a new
          password.
        </p>
      </div>

      <ForgotPasswordForm />

      <p className="text-center text-sm text-ink-muted">
        Remembered it?{" "}
        <Link
          href="/login"
          className="font-semibold text-brand-text underline-offset-2 hover:underline"
        >
          Log in
        </Link>
      </p>
    </div>
  );
}
