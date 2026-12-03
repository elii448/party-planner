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
