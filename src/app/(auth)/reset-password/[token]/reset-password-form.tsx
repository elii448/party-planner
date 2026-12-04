"use client";

import { useActionState } from "react";

import { SubmitButton } from "@/components/submit-button";
import { Field, FormMessage } from "@/components/ui";
import { idleState } from "@/lib/action-state";
import { resetPasswordAction } from "@/server/actions/auth";

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, formAction] = useActionState(resetPasswordAction, idleState);

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <input type="hidden" name="token" value={token} />

      <Field
        id="newPassword"
        name="newPassword"
        type="password"
        label="New password"
        autoComplete="new-password"
        required
        hint="At least 8 characters."
        error={state.fieldErrors?.newPassword}
      />

      <Field
        id="confirmNewPassword"
        name="confirmNewPassword"
        type="password"
        label="Confirm new password"
        autoComplete="new-password"
        required
        error={state.fieldErrors?.confirmNewPassword}
      />

      <FormMessage status={state.status} message={state.message} />

      <SubmitButton pendingLabel="Saving…">Save new password</SubmitButton>
    </form>
  );
}
