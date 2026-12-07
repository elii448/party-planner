"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePartyManager } from "@/server/access";
import { getCurrentUser } from "@/server/auth";
import { runDraw, unlockRoulette } from "@/server/draw";
import { DomainError } from "@/server/errors";

export async function runDrawAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const partyId = String(formData.get("partyId") ?? "");
  await requirePartyManager(partyId, user.id);

  try {
    await runDraw(partyId, user.id);
  } catch (error) {
    if (error instanceof DomainError) {
      revalidatePath(`/parties/${partyId}/roulette`);
      if (error.code === "ROULETTE_LOCKED") {
        redirect(`/parties/${partyId}/roulette?error=roulette_locked`);
      }
      if (error.code === "NEEDS_TWO_MEMBERS") {
        redirect(`/parties/${partyId}/roulette?error=min_members`);
      }
    }
    throw error;
  }

  revalidatePath(`/parties/${partyId}`);
  revalidatePath(`/parties/${partyId}/roulette`);
  revalidatePath("/roulettes");
  redirect(`/parties/${partyId}/roulette`);
}

/**
 * Unlocks the roulette for one draw. The next successful draw locks it again, so
 * this is a deliberate "everyone has joined" step rather than a toggle.
 */
export async function unlockRouletteAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const partyId = String(formData.get("partyId") ?? "");
  await requirePartyManager(partyId, user.id);

  await unlockRoulette(partyId);

  revalidatePath(`/parties/${partyId}/roulette`);
  redirect(`/parties/${partyId}/roulette`);
}
