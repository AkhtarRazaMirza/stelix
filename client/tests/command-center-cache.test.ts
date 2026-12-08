import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getOrLoadCommandCenterCache,
  invalidateCommandCenterCache,
  registerCommandCenterCacheReset,
} from "../lib/api/command-center-cache";

describe("Command Center cache invalidation across account switches", () => {
  it("clears both in-memory API entries and registered hook caches on full invalidation", async () => {
    let hookResetCount = 0;
    registerCommandCenterCacheReset(() => {
      hookResetCount += 1;
    });

    let loadCount = 0;
    const first = await getOrLoadCommandCenterCache("integrations", 60_000, async () => {
      loadCount += 1;
      return { user: "account-a" };
    });
    assert.deepEqual(first, { user: "account-a" });

    // Keyed invalidation clears the specific entry without resetting full session listeners
    invalidateCommandCenterCache(["integrations"]);
    assert.equal(hookResetCount, 0);

    const second = await getOrLoadCommandCenterCache("integrations", 60_000, async () => {
      loadCount += 1;
      return { user: "account-a-refreshed" };
    });
    assert.deepEqual(second, { user: "account-a-refreshed" });
    assert.equal(loadCount, 2);

    // Full invalidation (used on login/logout) triggers registered hook cache resets
    invalidateCommandCenterCache();
    assert.equal(hookResetCount, 1);

    const third = await getOrLoadCommandCenterCache("integrations", 60_000, async () => {
      loadCount += 1;
      return { user: "account-b" };
    });
    assert.deepEqual(third, { user: "account-b" });
    assert.equal(loadCount, 3);
  });
});
