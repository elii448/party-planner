import { z } from "zod";

import { JOIN_POLICIES, VISIBILITIES } from "./enums";

const name = z
  .string()
  .trim()
  .min(1, "Give the party a name.")
  .max(80, "Use at most 80 characters.");

const details = z
  .string()
  .trim()
  .max(500, "Use at most 500 characters.")
  .optional()
  .default("");

export const createPartySchema = z.object({
  name,
  details,
  visibility: z.enum(VISIBILITIES),
  joinPolicy: z.enum(JOIN_POLICIES).default("OPEN"),
});

export const updatePartySchema = createPartySchema;

export type CreatePartyInput = z.infer<typeof createPartySchema>;

/** Join policy only matters for public parties. */
export function effectiveJoinPolicy(
  visibility: string,
  joinPolicy: string,
): "OPEN" | "APPROVAL" {
  if (visibility !== "PUBLIC") return "OPEN";
  return joinPolicy === "APPROVAL" ? "APPROVAL" : "OPEN";
}
