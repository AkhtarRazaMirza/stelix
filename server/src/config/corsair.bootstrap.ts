import { createDecipheriv, randomUUID, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { corsair, corsairPool } from "../corsair.js";
import { env } from "../env.js";
import { logger } from "./logger.js";
import { INTEGRATION_PROVIDERS } from "../types/integration.types.js";

const scryptAsync = promisify(scrypt);

let bootstrapped = false;

export function resetCorsairBootstrapForTests(): void {
  bootstrapped = false;
}

/**
 * Verifies whether a stored Corsair DEK can be decrypted with the current KEK
 * BEFORE invoking Corsair's key manager (which caches the integration row in memory).
 */
export async function canDecryptCorsairDek(
  encryptedDek: string,
  kek: string
): Promise<boolean> {
  try {
    const [saltB64, ivB64, tagB64, cipherB64] = encryptedDek.split(":");
    if (!saltB64 || !ivB64 || !tagB64 || !cipherB64) {
      return false;
    }

    const salt = Buffer.from(saltB64, "base64");
    const iv = Buffer.from(ivB64, "base64");
    const authTag = Buffer.from(tagB64, "base64");
    const cipher = Buffer.from(cipherB64, "base64");

    const derivedKey = (await scryptAsync(kek, salt, 32)) as Buffer;
    const decipher = createDecipheriv("aes-256-gcm", derivedKey, iv, {
      authTagLength: 16,
    });
    decipher.setAuthTag(authTag);
    Buffer.concat([decipher.update(cipher), decipher.final()]);
    return true;
  } catch {
    return false;
  }
}

function isUndefinedTableError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "42P01"
  );
}

export async function bootstrapCorsairCredentials(): Promise<void> {
  if (bootstrapped) {
    return;
  }

  const hasGoogleOAuth =
    Boolean(env.GOOGLE_OAUTH_CLIENT_ID?.trim()) &&
    Boolean(env.GOOGLE_OAUTH_CLIENT_SECRET?.trim());

  if (!hasGoogleOAuth) {
    logger.warn(
      "Google OAuth credentials not configured; skipping Corsair OAuth bootstrap for Gmail and Google Calendar"
    );
    bootstrapped = true;
    return;
  }

  const keys = corsair.keys as Record<string, any>;

  for (const provider of INTEGRATION_PROVIDERS) {
    const pluginKeys = keys[provider];

    if (!pluginKeys) {
      throw new Error(`Corsair plugin keys missing for provider: ${provider}`);
    }

    let existing;
    try {
      existing = await corsairPool.query<{ id: string; dek: string | null }>(
        `SELECT id, dek FROM corsair_integrations WHERE name = $1 LIMIT 1`,
        [provider]
      );
    } catch (error) {
      if (isUndefinedTableError(error)) {
        throw new Error(
          "Database schema is missing corsair_integrations table. Run 'npm run migrate' before starting the server."
        );
      }
      throw error;
    }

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
    } else {
      const existingRow = existing.rows[0];
      const dekValid = await canDecryptCorsairDek(
        existingRow.dek!,
        env.CORSAIR_KEK
      );
      if (!dekValid) {
        logger.warn(
          "Corsair integration DEK could not be decrypted with current CORSAIR_KEK; re-keying app integration credentials (existing user OAuth connections may require reconnect)",
          { provider }
        );
        await corsairPool.query(
          `UPDATE corsair_integrations
           SET dek = NULL, config = '{}'::jsonb, updated_at = NOW()
           WHERE id = $1`,
          [existingRow.id]
        );
        await pluginKeys.issue_new_dek();
      }
    }

    await pluginKeys.set_client_id(env.GOOGLE_OAUTH_CLIENT_ID);
    await pluginKeys.set_client_secret(env.GOOGLE_OAUTH_CLIENT_SECRET);
    await pluginKeys.set_redirect_url(env.CORSAIR_OAUTH_REDIRECT_URI);

    logger.info("Corsair integration credentials configured", { provider });
  }

  bootstrapped = true;
}
