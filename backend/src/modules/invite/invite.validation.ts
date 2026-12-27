import { z } from "zod";

export const createInviteSchema = z.object({
  role: z.enum(["ADMIN", "MEMBER"]).default("MEMBER"),
  // how many people can join with this one link
  maxUses: z.number().int().min(1).max(100).default(10),
});

export type CreateInviteInput = z.infer<typeof createInviteSchema>;
