"use client";

import { useActionState } from "react";

import { SubmitButton } from "@/components/submit-button";
import { Field, FormMessage } from "@/components/ui";
import { idleState } from "@/lib/action-state";
import { updateIdentityAction } from "@/server/actions/account";

export function IdentityForm({
  username,
  email,
}: {
  username: string;
  email: string | null;
}) {
  const [state, formAction] = useActionState(updateIdentityAction, idleState);

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <Field
        id="username"
        name="username"
        label="Username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
        hint="Letters, numbers, and underscores. This is what you sign in with."
        defaultValue={state.values?.username ?? username}
        error={state.fieldErrors?.username}
      />

      <Field
        id="email"
        name="email"
        type="email"
        label="Email address"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        hint="Only used to reset your password. Leave blank to remove it."
        defaultValue={state.values?.email ?? email ?? ""}
        error={state.fieldErrors?.email}
      />

      <FormMessage status={state.status} message={state.message} />

      <SubmitButton pendingLabel="Saving…">Save details</SubmitButton>
    </form>
  );
}
