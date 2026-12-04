import { randomUUID } from "node:crypto";
import { corsair, corsairPool } from "../corsair.js";
import { env } from "../env.js";
import { logger } from "./logger.js";
import { INTEGRATION_PROVIDERS } from "../types/integration.types.js";

let bootstrapped = false;

export async function bootstrapCorsairCredentials() {
  if (bootstrapped) {
    return;
  }

  const keys = corsair.keys as Record<string, any>;

  for (const provider of INTEGRATION_PROVIDERS) {
    const pluginKeys = keys[provider];

    if (!pluginKeys) {
      throw new Error(`Corsair plugin keys missing for provider: ${provider}`);
    }

    const existing = await corsairPool.query<{ id: string; dek: string | null }>(
      `SELECT id, dek FROM corsair_integrations WHERE name = $1 LIMIT 1`,
      [provider]
    );
    if (existing.rowCount === 0) {
      await corsairPool.query(
        `INSERT INTO corsair_integrations (id, name, config, created_at, updated_at)
         VALUES ($1, $2, '{}'::jsonb, NOW(), NOW())`,
        [randomUUID(), provider]
      );
      await pluginKeys.issue_new_dek();
      logger.info("Initialized Corsair integration record", { provider });
    } else if (!existing.rows[0]?.dek) {
      await pluginKeys.issue_new_dek();
    }

    await pluginKeys.set_client_id(env.GOOGLE_OAUTH_CLIENT_ID);
    await pluginKeys.set_client_secret(env.GOOGLE_OAUTH_CLIENT_SECRET);
    await pluginKeys.set_redirect_url(env.CORSAIR_OAUTH_REDIRECT_URI);

    logger.info("Corsair integration credentials configured", { provider });
  }

  bootstrapped = true;
}
