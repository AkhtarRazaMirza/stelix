import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import { isValidSessionCookieToken } from "../lib/auth/session-cookie";

function makeJwt(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  secret = "test-secret"
): string {
  const b64 = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
  const signingInput = `${b64(header)}.${b64(payload)}`;
  const sig = createHmac("sha256", secret).update(signingInput).digest("base64url");
  return `${signingInput}.${sig}`;
}

describe("isValidSessionCookieToken (Next.js Edge middleware check)", () => {
  it("accepts a valid non-expired HS256 JWT", async () => {
    const now = Date.now();
    const token = makeJwt(
      { alg: "HS256", typ: "JWT" },
      { userId: "user-123", exp: Math.floor(now / 1000) + 3600 },
      "my-secret"
    );

    assert.equal(await isValidSessionCookieToken(token, undefined, now), true);
    assert.equal(await isValidSessionCookieToken(token, "my-secret", now), true);
  });

  it("rejects expired JWTs", async () => {
    const now = Date.now();
    const expired = makeJwt(
      { alg: "HS256", typ: "JWT" },
      { userId: "user-123", exp: Math.floor(now / 1000) - 5 },
      "my-secret"
    );

    assert.equal(await isValidSessionCookieToken(expired, undefined, now), false);
    assert.equal(await isValidSessionCookieToken(expired, "my-secret", now), false);
  });

  it("rejects malformed tokens, missing subjects, alg=none, and wrong signatures", async () => {
    const now = Date.now();
    const futureExp = Math.floor(now / 1000) + 3600;

    assert.equal(await isValidSessionCookieToken(undefined, undefined, now), false);
    assert.equal(await isValidSessionCookieToken("invalid.token", undefined, now), false);

    const algNone = makeJwt({ alg: "none" }, { userId: "u1", exp: futureExp });
    assert.equal(await isValidSessionCookieToken(algNone, undefined, now), false);

    const noSub = makeJwt({ alg: "HS256" }, { exp: futureExp });
    assert.equal(await isValidSessionCookieToken(noSub, undefined, now), false);

    const validSigned = makeJwt(
      { alg: "HS256" },
      { userId: "u1", exp: futureExp },
      "real-secret"
    );
    assert.equal(
      await isValidSessionCookieToken(validSigned, "wrong-secret", now),
      false
    );
  });
});
