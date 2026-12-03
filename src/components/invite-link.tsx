"use client";

import { useState } from "react";

import { cn, inputClass, secondaryButtonClass } from "@/components/ui";

export function InviteLink({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);

  const path = `/join/${token}`;

  async function copy() {
    const url =
      typeof window === "undefined" ? path : new URL(path, window.location.origin).toString();
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-2">
      <label htmlFor="invite-link" className="mb-1.5 block text-sm font-medium text-ink-muted">
        Invite link
      </label>
      <div className="flex gap-2">
        <input
          id="invite-link"
          readOnly
          value={path}
          onFocus={(event) => event.currentTarget.select()}
          className={cn(inputClass, "font-mono text-sm")}
        />
        <button type="button" onClick={copy} className={cn(secondaryButtonClass, "shrink-0")}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p aria-live="polite" className="sr-only">
        {copied ? "Invite link copied" : ""}
      </p>
      <p className="text-sm text-ink-subtle">
        Anyone signed in who opens this link joins the party
        {` (or requests to join, if approval is required).`} Treat it as private to your
        guest list.
      </p>
    </div>
  );
}
