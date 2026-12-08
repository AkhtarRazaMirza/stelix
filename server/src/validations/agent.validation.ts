import { z } from "zod";

export const agentChatSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});
