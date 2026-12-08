interface JwtHeader {
  alg?: unknown;
  typ?: unknown;
}

interface JwtPayload {
  userId?: unknown;
  sub?: unknown;
  exp?: unknown;
}

function decodeBase64UrlToBytes(input: string): Uint8Array | null {
  try {
    const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(
      normalized.length + ((4 - (normalized.length % 4)) % 4),
      "="
    );
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function decodeBase64UrlJson<T>(input: string): T | null {
  const bytes = decodeBase64UrlToBytes(input);
  if (!bytes) return null;
  try {
    const text = new TextDecoder().decode(bytes);
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function verifyHs256Signature(
  signingInput: string,
  signatureB64Url: string,
  secret: string
): Promise<boolean> {
  const sigBytes = decodeBase64UrlToBytes(signatureB64Url);
  if (!sigBytes || sigBytes.length !== 32) return false;

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  return crypto.subtle.verify(
    "HMAC",
    key,
    sigBytes as BufferSource,
    enc.encode(signingInput)
  );
}

/**
 * Validates the `accessToken` JWT in Next.js Edge middleware:
 *   - Rejects malformed tokens, non-HS256 headers, missing user subject/id,
 *     and expired tokens (`exp <= now`).
 *   - When `JWT_ACCESS_TOKEN_SECRET` is configured in the Next.js runtime, also
 *     cryptographically verifies the HS256 HMAC signature via Web Crypto.
 */
export async function isValidSessionCookieToken(
  token: string | undefined,
  secret: string | undefined = process.env.JWT_ACCESS_TOKEN_SECRET,
  nowMs: number = Date.now()
): Promise<boolean> {
  if (!token || typeof token !== "string") return false;

  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [headerPart, payloadPart, signaturePart] = parts;
  if (!headerPart || !payloadPart || !signaturePart) return false;

  const header = decodeBase64UrlJson<JwtHeader>(headerPart);
  if (!header || header.alg !== "HS256") return false;

  const payload = decodeBase64UrlJson<JwtPayload>(payloadPart);
  if (!payload) return false;

  const hasSubject =
    (typeof payload.userId === "string" && payload.userId.length > 0) ||
    (typeof payload.sub === "string" && payload.sub.length > 0);
  if (!hasSubject) return false;

  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) {
    return false;
  }
  if (payload.exp * 1000 <= nowMs) {
    return false;
  }

  if (secret && secret.trim().length > 0) {
    return verifyHs256Signature(`${headerPart}.${payloadPart}`, signaturePart, secret);
  }

  return true;
}
