import { generateOAuthUrl, processOAuthCallback, decodeOAuthState } from "corsair/oauth";

import { corsair } from "../corsair.js";
import { env } from "../env.js";
import { logger } from "../config/logger.js";
import { ForbiddenError, AppError, ValidationError } from "../errors/app.errors.js";
import { IntegrationRepository } from "../repositories/integration.repository.js";
import { CorsairService } from "./corsair.service.js";
import type {
  IntegrationProvider,
  CreateIntegrationInput,
} from "../types/integration.types.js";

export class OAuthService {
  constructor(
    private readonly integrationRepository = new IntegrationRepository(),
    private readonly corsairService = new CorsairService()
  ) {}

  public async getConnectUrl(userId: string, provider: IntegrationProvider) {
    if (
      !env.GOOGLE_OAUTH_CLIENT_ID?.trim() ||
      !env.GOOGLE_OAUTH_CLIENT_SECRET?.trim()
    ) {
      throw new AppError(
        "Google OAuth credentials are not configured on this server",
        503,
        "INTEGRATION_NOT_CONFIGURED"
      );
    }

    logger.info("Generating OAuth connect URL", { userId, provider });

    const { url } = await generateOAuthUrl(corsair, provider, {
      tenantId: userId,
      redirectUri: env.CORSAIR_OAUTH_REDIRECT_URI,
    });

    return { url };
  }

  public async handleCallback(userId: string, code: string, state: string) {
    const decoded = decodeOAuthState(state);

    if (!decoded) {
      throw new ValidationError("Invalid or expired OAuth state");
    }

    if (decoded.tenantId !== userId) {
      throw new ForbiddenError("OAuth state does not belong to this user");
    }

    const { plugin } = await processOAuthCallback(corsair, {
      code,
      state,
      redirectUri: env.CORSAIR_OAUTH_REDIRECT_URI,
    });

    const provider = plugin as IntegrationProvider;

    await this.upsertIntegration(userId, provider);

    // Clear cached Corsair status and any prior reconnect-required flag so the
    // next GET /api/integrations call immediately reflects the new connection.
    this.corsairService.clearReconnectRequired(userId, provider);

    let hasRefreshToken: boolean | null = null;
    try {
      const tenant = corsair.withTenant(userId) as Record<string, any>;
      const getRefresh = tenant[provider]?.keys?.get_refresh_token;
      if (typeof getRefresh === "function") {
        hasRefreshToken = Boolean(await getRefresh());
      }
    } catch {
      hasRefreshToken = null;
    }

    if (hasRefreshToken === false) {
      logger.warn("OAuth callback completed without persisted refresh token", {
        userId,
        provider,
      });
    }

    logger.info("OAuth callback completed", {
      userId,
      provider,
      hasRefreshToken,
    });

    return { provider };
  }

  private async upsertIntegration(
    userId: string,
    provider: IntegrationProvider
  ) {
    const existing = await this.integrationRepository.getByProvider(
      userId,
      provider
    );

    if (existing) {
      return existing;
    }

    return this.integrationRepository.create({
      userId,
      provider,
      corsairAccountId: userId,
    } satisfies CreateIntegrationInput);
  }
}
