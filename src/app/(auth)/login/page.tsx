import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { safeRedirectPath } from "@/lib/action-state";
import { getCurrentUser } from "@/server/auth";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const user = await getCurrentUser();
  if (user) redirect(safeRedirectPath(next) ?? "/parties");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Welcome back</h1>
        <p className="mt-1 text-sm text-slate-600">Log in to see your parties.</p>
      </div>

      <LoginForm next={next} />

      <p className="text-center text-sm text-slate-600">
        New here?{" "}
        <Link
          href="/signup"
          className="font-semibold text-indigo-600 underline-offset-2 hover:underline"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
