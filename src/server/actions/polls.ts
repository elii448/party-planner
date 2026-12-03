"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { errorState, successState, type ActionState } from "@/lib/action-state";
import { parsePollInput } from "@/lib/poll-validation";
import { requireActiveParty, requirePartyManager } from "@/server/access";
import { getCurrentUser } from "@/server/auth";
import { DomainError } from "@/server/errors";
import {
  addOption,
  castVote,
  closePoll,
  confirmOption,
  createPoll,
  reopenDatePoll,
} from "@/server/polls";

function pollPath(partyId: string, pollId: string): string {
  return `/parties/${partyId}/polls/${pollId}`;
}

function refreshPoll(partyId: string, pollId: string): void {
  revalidatePath(`/parties/${partyId}`);
  revalidatePath(`/parties/${partyId}/polls`);
  revalidatePath(pollPath(partyId, pollId));
}

export async function createPollAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const partyId = String(formData.get("partyId") ?? "");
  await requirePartyManager(partyId, user.id);

  const parsed = parsePollInput({
    type: String(formData.get("type") ?? ""),
    topic: String(formData.get("topic") ?? ""),
    options: formData.getAll("option").map((value) => String(value)),
  });
  if (!parsed.ok) {
    return errorState(parsed.message, parsed.fieldErrors);
  }

  let pollId: string;
  try {
    const poll = await createPoll(partyId, user.id, parsed.data);
    pollId = poll.id;
  } catch (error) {
    if (error instanceof DomainError) return errorState(error.message);
    throw error;
  }

  revalidatePath(`/parties/${partyId}`);
  revalidatePath(`/parties/${partyId}/polls`);
  redirect(pollPath(partyId, pollId));
}

export async function addOptionAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const partyId = String(formData.get("partyId") ?? "");
  const pollId = String(formData.get("pollId") ?? "");
  await requirePartyManager(partyId, user.id);

  const label = String(formData.get("label") ?? "").trim();
  if (!label) return errorState(undefined, { label: "Type an option first." });
  if (label.length > 100) {
    return errorState(undefined, { label: "Keep the option under 100 characters." });
  }

  try {
    await addOption(partyId, pollId, label);
  } catch (error) {
    if (error instanceof DomainError) return errorState(error.message);
    throw error;
  }

  refreshPoll(partyId, pollId);
  return successState("Option added.");
}

export async function castVoteAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const partyId = String(formData.get("partyId") ?? "");
  const pollId = String(formData.get("pollId") ?? "");
  const optionId = String(formData.get("optionId") ?? "");
  await requireActiveParty(partyId, user.id);

  try {
    await castVote(partyId, pollId, optionId, user.id);
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
  }

  refreshPoll(partyId, pollId);
  redirect(pollPath(partyId, pollId));
}

export async function closePollAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const partyId = String(formData.get("partyId") ?? "");
  const pollId = String(formData.get("pollId") ?? "");
  await requirePartyManager(partyId, user.id);

  const result = await closePoll(partyId, pollId);
  refreshPoll(partyId, pollId);

  if (result.status === "no_votes") {
    redirect(`${pollPath(partyId, pollId)}?error=no_votes`);
  }
  redirect(pollPath(partyId, pollId));
}

export async function reopenDatePollAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const partyId = String(formData.get("partyId") ?? "");
  const pollId = String(formData.get("pollId") ?? "");
  await requirePartyManager(partyId, user.id);

  try {
    await reopenDatePoll(partyId, pollId);
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
  }

  refreshPoll(partyId, pollId);
  revalidatePath("/calendar");
  redirect(pollPath(partyId, pollId));
}

export async function confirmOptionAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const partyId = String(formData.get("partyId") ?? "");
  const pollId = String(formData.get("pollId") ?? "");
  const optionId = String(formData.get("optionId") ?? "");
  await requirePartyManager(partyId, user.id);

  try {
    await confirmOption(partyId, pollId, optionId);
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
  }

  refreshPoll(partyId, pollId);
  redirect(pollPath(partyId, pollId));
}
