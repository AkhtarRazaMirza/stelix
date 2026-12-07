import type { Response } from "express";
import type { AuthRequest } from "../middleware/auth.middleware.js";
import { AgentService } from "../agents/agent.service.js";
import { logger } from "../config/logger.js";
import { ValidationError } from "../errors/app.errors.js";

const agentService = new AgentService();

export class AgentController {
  async chat(req: AuthRequest, res: Response) {
    const { message, idempotencyKey: bodyKey } = req.body as {
      message: string;
      idempotencyKey?: string;
    };

    const headerKeyRaw = req.header("idempotency-key")?.trim();
    if (
      headerKeyRaw !== undefined &&
      headerKeyRaw.length > 0 &&
      (headerKeyRaw.length < 8 || headerKeyRaw.length > 128)
    ) {
      throw new ValidationError(
        "Idempotency-Key header must be between 8 and 128 characters."
      );
    }

    const idempotencyKey = bodyKey || (headerKeyRaw || undefined);

    logger.info("POST /api/agent/chat", {
      userId: req.userId,
      requestId: req.requestId,
      route: req.path,
      messageLength: message.length,
      hasIdempotencyKey: Boolean(idempotencyKey),
    });

    const result = await agentService.chat(
      req.userId!,
      message,
      idempotencyKey ? { idempotencyKey } : {}
    );

    res.status(200).json(result);
  }
}
