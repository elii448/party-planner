"use client";

import { useActionState } from "react";

import { SubmitButton } from "@/components/submit-button";
import { Field, FormMessage } from "@/components/ui";
import { idleState } from "@/lib/action-state";
import { signUpAction } from "@/server/actions/auth";

export function SignUpForm() {
  const [state, formAction] = useActionState(signUpAction, idleState);

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <Field
        id="fullName"
        name="fullName"
        label="Full name"
        autoComplete="name"
        required
        defaultValue={state.values?.fullName ?? ""}
        error={state.fieldErrors?.fullName}
      />

      <Field
        id="username"
        name="username"
        label="Username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
        hint="Letters, numbers, and underscores."
        defaultValue={state.values?.username ?? ""}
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
        required
        hint="Only used to reset your password."
        defaultValue={state.values?.email ?? ""}
        error={state.fieldErrors?.email}
      />

      <Field
        id="password"
        name="password"
        type="password"
        label="Password"
        autoComplete="new-password"
        required
        hint="At least 8 characters."
        error={state.fieldErrors?.password}
      />

      <Field
        id="confirmPassword"
        name="confirmPassword"
        type="password"
        label="Confirm password"
        autoComplete="new-password"
        required
        error={state.fieldErrors?.confirmPassword}
      />

      <FormMessage status={state.status} message={state.message} />

      <SubmitButton pendingLabel="Creating account…">Create account</SubmitButton>
    </form>
  );
}
