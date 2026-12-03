"use client";

import { useActionState } from "react";

import { SubmitButton } from "@/components/submit-button";
import { FormMessage, inputClass, labelClass } from "@/components/ui";
import { idleState } from "@/lib/action-state";
import { addOptionAction } from "@/server/actions/polls";

export function AddOptionForm({
  partyId,
  pollId,
  isDate,
}: {
  partyId: string;
  pollId: string;
  isDate: boolean;
}) {
  const [state, formAction] = useActionState(addOptionAction, idleState);

  return (
    <form action={formAction} className="mt-4 space-y-3 border-t border-line-subtle pt-4">
      <input type="hidden" name="partyId" value={partyId} />
      <input type="hidden" name="pollId" value={pollId} />

      <div>
        <label htmlFor="label" className={labelClass}>
          Add an option
        </label>
        <input
          id="label"
          name="label"
          type={isDate ? "date" : "text"}
          className={inputClass}
          aria-invalid={state.fieldErrors?.label ? true : undefined}
          aria-describedby={state.fieldErrors?.label ? "label-error" : undefined}
        />
        {state.fieldErrors?.label ? (
          <p id="label-error" className="mt-1.5 text-sm font-medium text-danger-fg">
            {state.fieldErrors.label}
          </p>
        ) : null}
      </div>

      <FormMessage status={state.status} message={state.message} />

      <SubmitButton inline pendingLabel="Adding…">
        Add option
      </SubmitButton>
    </form>
  );
}
