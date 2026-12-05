import { formatPartyDate } from "./format";

export function roleLabel(role: string): string {
  switch (role) {
    case "ORGANIZER":
      return "Organizer";
    case "CO_ORGANIZER":
      return "Co-organizer";
    default:
      return "Member";
  }
}

export function pollTitle(type: string, topic: string | null, round = 1): string {
  if (type === "DATE") return round > 1 ? `Date poll · round ${round}` : "Date poll";
  if (type === "PLACE") return "Place poll";
  const trimmed = topic?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : "Poll";
}

/** Date poll options are stored as ISO dates; everything else is free text. */
export function optionLabel(type: string, label: string): string {
  if (type === "DATE") return formatPartyDate(label) ?? label;
  return label;
}

export type IdentitySnapshot = { username: string; email: string | null };

/**
 * What to tell the user after their sign-in details changed. Clearing the
 * address has its own wording: password reset stops working, so promising that
 * reset links "go to the new address" would be false.
 */
export function identitySuccessMessage(
  previous: IdentitySnapshot,
  next: IdentitySnapshot,
): string {
  const usernameChanged = previous.username !== next.username;
  const emailChanged = previous.email !== next.email;

  if (emailChanged && next.email === null) {
    return usernameChanged
      ? "Username updated and email removed. Password reset is no longer available."
      : "Email removed. Password reset is no longer available for this account.";
  }
  if (usernameChanged && emailChanged) {
    return "Username and email updated. Use your new username to sign in next time.";
  }
  if (usernameChanged) {
    return "Username updated. Use your new username to sign in next time.";
  }
  return "Email updated. Password reset links now go to the new address.";
}
