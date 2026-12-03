"use client";

import { useActionState } from "react";

import { SubmitButton } from "@/components/submit-button";
import { Field, FormMessage } from "@/components/ui";
import { idleState } from "@/lib/action-state";
import { changePasswordAction } from "@/server/actions/auth";

export function PasswordForm() {
  const [state, formAction] = useActionState(changePasswordAction, idleState);

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <Field
        id="currentPassword"
        name="currentPassword"
        type="password"
        label="Current password"
        autoComplete="current-password"
        required
        error={state.fieldErrors?.currentPassword}
      />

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

      <SubmitButton pendingLabel="Saving…">Change password</SubmitButton>
    </form>
  );
}
