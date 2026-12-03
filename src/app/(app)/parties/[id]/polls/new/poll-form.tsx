"use client";

import { useActionState, useState } from "react";

import { SubmitButton } from "@/components/submit-button";
import {
  Field,
  FormMessage,
  labelClass,
  secondaryButtonClass,
} from "@/components/ui";
import { idleState } from "@/lib/action-state";
import type { PollType } from "@/lib/enums";
import { todayIsoDate } from "@/lib/format";
import { createPollAction } from "@/server/actions/polls";

const TYPES: Array<{
  value: PollType;
  label: string;
  description: string;
}> = [
  {
    value: "DATE",
    label: "Date poll",
    description: "Offer explicit dates; the winner becomes the party date.",
  },
  {
    value: "PLACE",
    label: "Place poll",
    description: "Offer places as free text; the winner becomes the confirmed place.",
  },
  {
    value: "OTHER",
    label: "Something else",
    description: "Ask anything else the group has to decide.",
  },
];

export function PollForm({
  partyId,
  hasDatePoll,
  defaultType,
}: {
  partyId: string;
  hasDatePoll: boolean;
  defaultType?: PollType;
}) {
  const [state, formAction] = useActionState(createPollAction, idleState);
  const [type, setType] = useState<PollType>(
    defaultType === "DATE" && hasDatePoll
      ? "PLACE"
      : (defaultType ?? (hasDatePoll ? "PLACE" : "DATE")),
  );
  const [optionCount, setOptionCount] = useState(3);

  const isDate = type === "DATE";

  return (
    <form action={formAction} className="space-y-6" noValidate>
      <input type="hidden" name="partyId" value={partyId} />

      <fieldset>
        <legend className={labelClass}>What is this poll for?</legend>
        <div className="space-y-2">
          {TYPES.map((option) => {
            const disabled = option.value === "DATE" && hasDatePoll;
            const selected = type === option.value;
            return (
              <label
                key={option.value}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-3 transition ${
                  selected
                    ? "border-indigo-500 ring-2 ring-indigo-100"
                    : "border-slate-200"
                } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
              >
                <input
                  type="radio"
                  name="type"
                  value={option.value}
                  checked={selected}
                  disabled={disabled}
                  onChange={() => {
                    setType(option.value);
                    setOptionCount(3);
                  }}
                  className="mt-1 h-4 w-4 accent-indigo-600"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-900">
                    {option.label}
                  </span>
                  <span className="mt-0.5 block text-sm text-slate-600">
                    {option.description}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        {hasDatePoll ? (
          <p className="mt-1.5 text-sm text-slate-500">
            This party already has a date poll. Reopen it to reschedule.
          </p>
        ) : null}
        {state.fieldErrors?.type ? (
          <p className="mt-1.5 text-sm font-medium text-rose-600">
            {state.fieldErrors.type}
          </p>
        ) : null}
      </fieldset>

      {type === "OTHER" ? (
        <Field
          id="topic"
          name="topic"
          label="Topic"
          placeholder="What should guests bring?"
          required
          error={state.fieldErrors?.topic}
        />
      ) : null}

      <fieldset className="space-y-3">
        <legend className={labelClass}>
          {isDate ? "Which dates should be on the ballot?" : "What are the options?"}
        </legend>

        {Array.from({ length: optionCount }).map((_, index) => (
          <Field
            key={`${type}-${index}`}
            id={`option-${index}`}
            name="option"
            type={isDate ? "date" : "text"}
            min={isDate ? todayIsoDate() : undefined}
            label={`${isDate ? "Date" : "Option"} ${index + 1}`}
            placeholder={isDate ? undefined : type === "PLACE" ? "e.g. The back garden" : "e.g. Bring a dish"}
            required
            error={index === 0 ? state.fieldErrors?.options : undefined}
          />
        ))}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={optionCount >= 8}
            onClick={() => setOptionCount((count) => Math.min(8, count + 1))}
          >
            Add another option
          </button>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={optionCount <= 2}
            onClick={() => setOptionCount((count) => Math.max(2, count - 1))}
          >
            Remove last
          </button>
        </div>
      </fieldset>

      <FormMessage status={state.status} message={state.message} />

      <SubmitButton pendingLabel="Creating poll…">Create poll</SubmitButton>
    </form>
  );
}
