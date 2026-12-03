"use client";

import { useActionState } from "react";

import { SubmitButton } from "@/components/submit-button";
import { Field, FormMessage, RadioGroup, TextareaField } from "@/components/ui";
import { idleState } from "@/lib/action-state";
import { createPartyAction } from "@/server/actions/parties";

export function CreatePartyForm() {
  const [state, formAction] = useActionState(createPartyAction, idleState);

  return (
    <form action={formAction} className="space-y-6" noValidate>
      <Field
        id="name"
        name="name"
        label="Party name"
        placeholder="Sam's 30th"
        required
        defaultValue={state.values?.name ?? ""}
        error={state.fieldErrors?.name}
      />

      <TextareaField
        id="details"
        name="details"
        label="Details (optional)"
        hint="Theme, what to bring, anything guests should know."
        defaultValue={state.values?.details ?? ""}
        error={state.fieldErrors?.details}
      />

      <RadioGroup
        name="visibility"
        legend="Who can see it"
        defaultValue={state.values?.visibility ?? "PRIVATE"}
        options={[
          {
            value: "PRIVATE",
            label: "Private",
            description: "Only people with your invite link can join.",
          },
          {
            value: "PUBLIC",
            label: "Public",
            description: "Anyone can find it in the public list.",
          },
        ]}
      />

      <RadioGroup
        name="joinPolicy"
        legend="How people join (public parties)"
        hint="Private parties always join through the invite link."
        defaultValue={state.values?.joinPolicy ?? "OPEN"}
        options={[
          {
            value: "OPEN",
            label: "Open join",
            description: "Anyone who finds it can join right away.",
          },
          {
            value: "APPROVAL",
            label: "Approval required",
            description: "You approve or decline each request.",
          },
        ]}
      />

      <FormMessage status={state.status} message={state.message} />

      <SubmitButton pendingLabel="Creating party…">Create party</SubmitButton>
    </form>
  );
}
