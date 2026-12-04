"use server";

import { revalidatePath } from "next/cache";

import { isTourStepId } from "@/lib/tour";
import { getCurrentUser } from "@/server/auth";
import {
  beginTour,
  completeTour,
  dismissTour,
  setTourStep,
} from "@/server/tour";

/**
 * Fire-and-forget from the tour overlay: the client owns the visible step, while
 * these writes are only the resume record. They return nothing and never
 * redirect, because they are not a navigation.
 *
 * `revalidatePath("/", "layout")` keeps the layout's tour read honest for the
 * next full render; the current page is not re-rendered by it.
 */

export async function beginTourAction(): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;

  await beginTour(user.id);
  revalidatePath("/", "layout");
}

export async function setTourStepAction(stepId: string): Promise<void> {
  const user = await getCurrentUser();
  if (!user || !isTourStepId(stepId)) return;

  await setTourStep(user.id, stepId);
  revalidatePath("/", "layout");
}

export async function dismissTourAction(): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;

  await dismissTour(user.id);
  revalidatePath("/", "layout");
}

export async function completeTourAction(): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;

  await completeTour(user.id);
  revalidatePath("/", "layout");
}
