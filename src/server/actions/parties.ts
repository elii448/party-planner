"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";

import {
  errorState,
  fieldErrorsFrom,
  readForm,
  type ActionState,
} from "@/lib/action-state";
import { createPartySchema } from "@/lib/party-validation";
import { requirePartyLead, requirePartyManager } from "@/server/access";
import { getCurrentUser } from "@/server/auth";
import {
  approveMembership,
  createParty,
  declineMembership,
  joinByInviteToken,
  requestToJoinPublicParty,
  setMemberRole,
  updateParty,
} from "@/server/parties";

export async function createPartyAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const values = readForm(formData);
  const echo = {
    name: values.name ?? "",
    details: values.details ?? "",
    visibility: values.visibility ?? "PRIVATE",
    joinPolicy: values.joinPolicy ?? "OPEN",
  };

  const parsed = createPartySchema.safeParse(values);
  if (!parsed.success) {
    return errorState("Check the highlighted fields.", fieldErrorsFrom(parsed.error), echo);
  }

  const party = await createParty(parsed.data, user.id);
  revalidatePath("/parties");
  redirect(`/parties/${party.id}`);
}

export async function updatePartyAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const partyId = String(formData.get("partyId") ?? "");
  await requirePartyLead(partyId, user.id);

  const values = readForm(formData);
  const echo = {
    name: values.name ?? "",
    details: values.details ?? "",
    visibility: values.visibility ?? "PRIVATE",
    joinPolicy: values.joinPolicy ?? "OPEN",
  };

  const parsed = createPartySchema.safeParse(values);
  if (!parsed.success) {
    return errorState("Check the highlighted fields.", fieldErrorsFrom(parsed.error), echo);
  }

  await updateParty(partyId, parsed.data);
  revalidatePath("/parties");
  revalidatePath(`/parties/${partyId}`);
  redirect(`/parties/${partyId}`);
}

/** Opening an invite link. GET shows the page; this action performs the join. */
export async function joinByInviteAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  const token = String(formData.get("token") ?? "");
  if (!user) redirect(`/login?next=${encodeURIComponent(`/join/${token}`)}`);

  const outcome = await joinByInviteToken(token, user.id);
  if (!outcome) notFound();

  revalidatePath("/parties");
  revalidatePath(`/parties/${outcome.partyId}`);
  redirect(`/parties/${outcome.partyId}`);
}

export async function requestToJoinAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  const partyId = String(formData.get("partyId") ?? "");
  if (!user) redirect("/login");

  const outcome = await requestToJoinPublicParty(partyId, user.id);
  if (!outcome) notFound();

  revalidatePath("/parties");
  revalidatePath(`/parties/${partyId}`);
  redirect(`/parties/${partyId}`);
}

export async function approveMemberAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const partyId = String(formData.get("partyId") ?? "");
  const membershipId = String(formData.get("membershipId") ?? "");
  await requirePartyManager(partyId, user.id);

  await approveMembership(partyId, membershipId);
  revalidatePath(`/parties/${partyId}`);
  revalidatePath(`/parties/${partyId}/members`);
  redirect(`/parties/${partyId}/members`);
}

export async function declineMemberAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const partyId = String(formData.get("partyId") ?? "");
  const membershipId = String(formData.get("membershipId") ?? "");
  await requirePartyManager(partyId, user.id);

  await declineMembership(partyId, membershipId);
  revalidatePath(`/parties/${partyId}`);
  revalidatePath(`/parties/${partyId}/members`);
  redirect(`/parties/${partyId}/members`);
}

export async function setMemberRoleAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const partyId = String(formData.get("partyId") ?? "");
  const userId = String(formData.get("userId") ?? "");
  const role = formData.get("role") === "CO_ORGANIZER" ? "CO_ORGANIZER" : "MEMBER";
  const access = await requirePartyLead(partyId, user.id);

  // The creator cannot demote themselves or change their own creator role.
  if (userId !== user.id && userId !== access.party.organizerId) {
    await setMemberRole(partyId, userId, role);
  }

  revalidatePath(`/parties/${partyId}`);
  revalidatePath(`/parties/${partyId}/members`);
  redirect(`/parties/${partyId}/members`);
}
