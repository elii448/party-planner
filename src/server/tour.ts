import { canManageParty, isLeadOrganizer, isPartyRole, isTourStatus } from "@/lib/enums";
import { normalizeTourStepId, type TourFacts } from "@/lib/tour";
import { prisma } from "@/server/db";

/**
 * The tour's persisted state. The row is the resume record only: the client owns
 * what is on screen, so no action here returns data to the UI.
 */
export type TourProgressState = {
  step: string;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "DISMISSED";
};

/** Null means the tour has never been started for this user. */
export async function getTourProgress(userId: string): Promise<TourProgressState | null> {
  const row = await prisma.tourProgress.findUnique({
    where: { userId },
    select: { step: true, status: true },
  });

  if (!row) return null;

  return {
    // A stale id or status is user-visible state only after a schema change;
    // normalise on read so the tour restarts instead of breaking.
    step: normalizeTourStepId(row.step),
    status: isTourStatus(row.status) ? row.status : "PENDING",
  };
}

/** The first active party decides which steps are live rather than explainers. */
export async function getTourFacts(userId: string): Promise<TourFacts> {
  const membership = await prisma.membership.findFirst({
    where: { userId, status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
    select: { partyId: true, role: true },
  });

  if (!membership) {
    return { partyId: null, canManage: false, isLead: false };
  }

  const role = isPartyRole(membership.role) ? membership.role : "MEMBER";

  return {
    partyId: membership.partyId,
    canManage: canManageParty(role),
    isLead: isLeadOrganizer(role),
  };
}

/**
 * Marks the auto-open as seen. Conditional on PENDING, so a close that lands
 * first is never overwritten by a late begin.
 */
export async function beginTour(userId: string): Promise<void> {
  const updated = await prisma.tourProgress.updateMany({
    where: { userId, status: "PENDING" },
    data: { status: "IN_PROGRESS" },
  });

  if (updated.count > 0) return;

  const existing = await prisma.tourProgress.findUnique({
    where: { userId },
    select: { id: true },
  });

  if (existing) return;

  try {
    await prisma.tourProgress.create({
      data: { userId, step: "parties", status: "IN_PROGRESS" },
    });
  } catch (error) {
    // A double mount can race the unique userId; the row we wanted exists.
    if ((error as { code?: string }).code !== "P2002") throw error;
  }
}

/** Saving a step also restarts a completed or dismissed tour. */
export async function setTourStep(userId: string, stepId: string): Promise<void> {
  const step = normalizeTourStepId(stepId);

  await prisma.tourProgress.upsert({
    where: { userId },
    create: { userId, step, status: "IN_PROGRESS" },
    update: { step, status: "IN_PROGRESS" },
  });
}

/** Closing keeps the step, so the permanent entry can resume it later. */
export async function dismissTour(userId: string): Promise<void> {
  await prisma.tourProgress.upsert({
    where: { userId },
    create: { userId, step: "parties", status: "DISMISSED" },
    update: { status: "DISMISSED" },
  });
}

export async function completeTour(userId: string): Promise<void> {
  await prisma.tourProgress.upsert({
    where: { userId },
    create: { userId, step: "account", status: "COMPLETED" },
    update: { step: "account", status: "COMPLETED" },
  });
}
