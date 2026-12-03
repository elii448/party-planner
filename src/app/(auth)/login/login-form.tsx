"use client";

import { useActionState } from "react";

import { SubmitButton } from "@/components/submit-button";
import { Field, FormMessage } from "@/components/ui";
import { idleState } from "@/lib/action-state";
import { signInAction } from "@/server/actions/auth";

export function LoginForm({ next }: { next?: string }) {
  const [state, formAction] = useActionState(signInAction, idleState);

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={next ?? ""} />

      <Field
        id="username"
        name="username"
        label="Username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
        defaultValue={state.values?.username ?? ""}
        error={state.fieldErrors?.username}
      />

      <Field
        id="password"
        name="password"
        type="password"
        label="Password"
        autoComplete="current-password"
        required
        error={state.fieldErrors?.password}
      />

      <FormMessage status={state.status} message={state.message} />

      <SubmitButton pendingLabel="Logging in…">Log in</SubmitButton>
    </form>
  );
}
