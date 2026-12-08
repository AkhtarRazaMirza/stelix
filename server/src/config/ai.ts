import { Groq } from "groq-sdk";
import { env } from "../env.js";
import { AppError } from "../errors/app.errors.js";

let groqClient: Groq | null = null;

export function getGroqClient(): Groq {
  if (!groqClient) {
    if (!env.GROQ_API_KEY?.trim()) {
      throw new AppError(
        "AI service is not configured (missing GROQ_API_KEY).",
        503,
        "AI_NOT_CONFIGURED"
      );
    }
    groqClient = new Groq({
      apiKey: env.GROQ_API_KEY,
      timeout: 30_000,
      maxRetries: 2,
    });
  }
  return groqClient;
}
