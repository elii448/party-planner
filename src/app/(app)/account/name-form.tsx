"use client";

import { useActionState } from "react";

import { SubmitButton } from "@/components/submit-button";
import { Field, FormMessage } from "@/components/ui";
import { idleState } from "@/lib/action-state";
import { updateFullNameAction } from "@/server/actions/account";

export function NameForm({ fullName }: { fullName: string }) {
  const [state, formAction] = useActionState(updateFullNameAction, idleState);

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <Field
        id="fullName"
        name="fullName"
        label="Full name"
        autoComplete="name"
        required
        defaultValue={state.values?.fullName ?? fullName}
        error={state.fieldErrors?.fullName}
      />

      <FormMessage status={state.status} message={state.message} />

      <SubmitButton pendingLabel="Saving…">Save name</SubmitButton>
    </form>
  );
}
