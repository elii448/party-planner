"use client";

import { useActionState } from "react";

import { SubmitButton } from "@/components/submit-button";
import { Field, FormMessage } from "@/components/ui";
import { idleState } from "@/lib/action-state";
import { requestPasswordResetAction } from "@/server/actions/auth";

export function ForgotPasswordForm() {
  const [state, formAction] = useActionState(requestPasswordResetAction, idleState);

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <Field
        id="email"
        name="email"
        type="email"
        label="Email address"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        required
        defaultValue={state.values?.email ?? ""}
        error={state.fieldErrors?.email}
      />

      <FormMessage status={state.status} message={state.message} />

      <SubmitButton pendingLabel="Sending…">Send reset link</SubmitButton>
    </form>
  );
}
