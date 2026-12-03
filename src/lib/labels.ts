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
