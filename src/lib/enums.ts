// Every "enum" lives here as a const tuple, and Postgres stores these as text
// columns: the allowed value set belongs to the app, not to a database type.

export const VISIBILITIES = ["PRIVATE", "PUBLIC"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const JOIN_POLICIES = ["OPEN", "APPROVAL"] as const;
export type JoinPolicy = (typeof JOIN_POLICIES)[number];

export const PARTY_ROLES = ["ORGANIZER", "CO_ORGANIZER", "MEMBER"] as const;
export type PartyRole = (typeof PARTY_ROLES)[number];

export const MEMBER_STATUSES = ["ACTIVE", "PENDING"] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

export const POLL_TYPES = ["DATE", "PLACE", "OTHER"] as const;
export type PollType = (typeof POLL_TYPES)[number];

export const POLL_STATUSES = ["OPEN", "CLOSED"] as const;
export type PollStatus = (typeof POLL_STATUSES)[number];

/** Where a user is in the first-run tour. PENDING means it has never opened. */
export const TOUR_STATUSES = ["PENDING", "IN_PROGRESS", "COMPLETED", "DISMISSED"] as const;
export type TourStatus = (typeof TOUR_STATUSES)[number];

export function isVisibility(value: string): value is Visibility {
  return (VISIBILITIES as readonly string[]).includes(value);
}

export function isJoinPolicy(value: string): value is JoinPolicy {
  return (JOIN_POLICIES as readonly string[]).includes(value);
}

export function isPartyRole(value: string): value is PartyRole {
  return (PARTY_ROLES as readonly string[]).includes(value);
}

export function isMemberStatus(value: string): value is MemberStatus {
  return (MEMBER_STATUSES as readonly string[]).includes(value);
}

export function isPollType(value: string): value is PollType {
  return (POLL_TYPES as readonly string[]).includes(value);
}

export function isPollStatus(value: string): value is PollStatus {
  return (POLL_STATUSES as readonly string[]).includes(value);
}

export function isTourStatus(value: string): value is TourStatus {
  return (TOUR_STATUSES as readonly string[]).includes(value);
}

/** Organizers and co-organizers may run polls and the draw. */
export function canManageParty(role: PartyRole | null | undefined): boolean {
  return role === "ORGANIZER" || role === "CO_ORGANIZER";
}

/** Only the party's creator may change visibility, join policy, and roles. */
export function isLeadOrganizer(role: PartyRole | null | undefined): boolean {
  return role === "ORGANIZER";
}
