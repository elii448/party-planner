import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { FormMessage } from "@/components/ui";
import { safeRedirectPath } from "@/lib/action-state";
import { getCurrentUser } from "@/server/auth";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reset?: string }>;
}) {
  const { next, reset } = await searchParams;
  const user = await getCurrentUser();
  if (user) redirect(safeRedirectPath(next) ?? "/parties");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">Welcome back</h1>
        <p className="mt-1 text-sm text-ink-muted">Log in to see your parties.</p>
      </div>

      {reset === "1" ? (
        <FormMessage
          status="success"
          message="Password changed. Log in with your new password."
        />
      ) : null}

      <LoginForm next={next} />

      <p className="text-center text-sm text-ink-muted">
        <Link
          href="/forgot-password"
          className="font-semibold text-brand-text underline-offset-2 hover:underline"
        >
          Forgot your password?
        </Link>
      </p>

      <p className="text-center text-sm text-ink-muted">
        New here?{" "}
        <Link
          href="/signup"
          className="font-semibold text-brand-text underline-offset-2 hover:underline"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
