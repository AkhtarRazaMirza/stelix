import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import jwt from "jsonwebtoken";

const { mockGroqCreate } = vi.hoisted(() => ({
  mockGroqCreate: vi.fn(),
}));

vi.mock("../config/ai.js", () => ({
  getGroqClient: () => ({
    chat: {
      completions: {
        create: mockGroqCreate,
      },
    },
  }),
}));

import { db } from "../config/db.js";
import { assertSafeTestDatabaseUrl } from "../config/test-db-guard.js";
import {
  agentActionExecutionsTable,
  agentRunsTable,
  aiChatsTable,
  usersTable,
} from "../db/schema.js";
import { AgentService } from "../agents/agent.service.js";
import { AgentExecutionStore } from "../agents/agent-execution.store.js";
import { ConflictError, IntegrationNotConnectedError } from "../errors/app.errors.js";
import { serverConfig } from "../config/server.js";
import { env } from "../env.js";
import type { GmailService } from "../services/gmail.service.js";
import type { CalendarService } from "../services/calendar.service.js";
import type { ProductivityService } from "../services/productivity/productivity.service.js";

const USER_A = "aaaa1111-1111-4111-8111-111111111111";
const USER_B = "bbbb2222-2222-4222-8222-222222222222";

function sendEmailToolCall(
  id: string,
  to = "john@example.com",
  subject = "Update",
  body = "Running 10 minutes late."
) {
  return {
    choices: [
      {
        message: {
          content: "",
          tool_calls: [
            {
              id,
              function: {
                name: "send_email",
                arguments: JSON.stringify({ to, subject, body }),
              },
            },
          ],
        },
      },
    ],
  };
}

describe("AgentService Durable Action Tracking & Idempotency (PostgreSQL Integration)", () => {
  let mockGmailService: { sendEmail: ReturnType<typeof vi.fn> };
  let agentService: AgentService;

  beforeAll(async () => {
    assertSafeTestDatabaseUrl(process.env.DATABASE_URL, process.env.NODE_ENV);
    await db.delete(usersTable).where(inArray(usersTable.id, [USER_A, USER_B]));
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    mockGroqCreate.mockReset();
    await db.delete(usersTable).where(inArray(usersTable.id, [USER_A, USER_B]));
    await db.insert(usersTable).values([
      { id: USER_A, fullName: "Agent User A", email: "agent-a@stelix.test" },
      { id: USER_B, fullName: "Agent User B", email: "agent-b@stelix.test" },
    ]);

    mockGmailService = {
      sendEmail: vi
        .fn()
        .mockResolvedValue({ id: "gmail-msg-1", threadId: "gmail-thr-1" }),
    };

    agentService = new AgentService(
      mockGmailService as unknown as GmailService,
      {} as CalendarService,
      {} as ProductivityService
    );
  });

  afterAll(async () => {
    assertSafeTestDatabaseUrl(process.env.DATABASE_URL, process.env.NODE_ENV);
    await db.delete(usersTable).where(inArray(usersTable.id, [USER_A, USER_B]));
  });

  it("handles action success followed by LLM timeout with partial success and never duplicates on retry (same key or new key)", async () => {
    // Attempt 1: Groq asks to send_email, Gmail succeeds, then Groq times out on follow-up summary
    mockGroqCreate
      .mockResolvedValueOnce(sendEmailToolCall("call-1"))
      .mockRejectedValueOnce(new Error("Groq upstream timeout"));

    const idempotencyKey = "idem-email-partial-001";
    const attempt1 = await agentService.chat(
      USER_A,
      "Send an email to john@example.com saying I'll be 10 minutes late",
      { idempotencyKey }
    );

    expect(attempt1.partialSuccess).toBe(true);
    expect(attempt1.actions).toHaveLength(1);
    expect(attempt1.actions[0]?.tool).toBe("send_email");
    expect(attempt1.actions[0]?.status).toBe("success");
    expect(attempt1.response).toMatch(/Completed 1 action/i);
    expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(1);

    // Durable Postgres rows persisted independently of LLM summary failure
    const runRows = await db
      .select()
      .from(agentRunsTable)
      .where(eq(agentRunsTable.id, attempt1.runId!));
    expect(runRows[0]?.status).toBe("partial_success");

    const actionRows = await db
      .select()
      .from(agentActionExecutionsTable)
      .where(eq(agentActionExecutionsTable.runId, attempt1.runId!));
    expect(actionRows).toHaveLength(1);
    expect(actionRows[0]?.status).toBe("succeeded");

    // Attempt 2 (Retry with same idempotencyKey): even if Groq emits send_email again, ledger blocks duplicate external send!
    mockGroqCreate
      .mockResolvedValueOnce(sendEmailToolCall("call-2"))
      .mockResolvedValueOnce({
        choices: [{ message: { content: "Email was already sent to John." } }],
      });

    const retrySameKey = await agentService.chat(
      USER_A,
      "Send an email to john@example.com saying I'll be 10 minutes late",
      { idempotencyKey }
    );

    expect(retrySameKey.partialSuccess).toBeUndefined();
    expect(retrySameKey.deduplicated).toBe(true);
    expect(retrySameKey.response).toBe("Email was already sent to John.");
    expect(retrySameKey.actions[0]?.detail?.deduplicated).toBe(true);
    // CRITICAL: sendEmail must STILL have executed only ONCE!
    expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(1);

    // Subsequent duplicate retry with same key on completed run bypasses Groq AND Gmail completely
    const callsBeforeThirdAttempt = mockGroqCreate.mock.calls.length;
    const retryAfterCompleted = await agentService.chat(
      USER_A,
      "Send an email to john@example.com saying I'll be 10 minutes late",
      { idempotencyKey }
    );
    expect(retryAfterCompleted.deduplicated).toBe(true);
    expect(mockGroqCreate.mock.calls.length).toBe(callsBeforeThirdAttempt);
    expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(1);

    // Chat history should have exact 1 user turn + final assistant turn (not duplicated user messages)
    const chatRows = await db
      .select()
      .from(aiChatsTable)
      .where(eq(aiChatsTable.userId, USER_A));
    expect(chatRows.filter((r) => r.role === "user")).toHaveLength(1);
  });

  it("blocks duplicate external execution even if client retries with no idempotencyKey after partial success", async () => {
    mockGroqCreate
      .mockResolvedValueOnce(sendEmailToolCall("call-no-key-1"))
      .mockRejectedValueOnce(new Error("Timeout after send"));

    const first = await agentService.chat(
      USER_A,
      "Email john@example.com Update"
    );
    expect(first.partialSuccess).toBe(true);
    expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(1);

    // Client retries WITHOUT sending idempotencyKey at all -> matches active partial_success run and reuses persisted result
    mockGroqCreate
      .mockResolvedValueOnce(sendEmailToolCall("call-no-key-2"))
      .mockResolvedValueOnce({
        choices: [{ message: { content: "Done, email sent once." } }],
      });

    const retry = await agentService.chat(
      USER_A,
      "Email john@example.com Update"
    );
    expect(retry.deduplicated).toBe(true);
    expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(1);
  });

  it("rejects mismatched payload on reused idempotencyKey with 409 ConflictError", async () => {
    mockGroqCreate.mockResolvedValueOnce({
      choices: [{ message: { content: "Summary." } }],
    });

    await agentService.chat(USER_A, "List tasks", {
      idempotencyKey: "idem-shared-key-1",
    });

    await expect(
      agentService.chat(USER_A, "Send email to someone@example.com", {
        idempotencyKey: "idem-shared-key-1",
      })
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("serializes concurrent identical requests (same key and different keys) so side effects execute at most once", async () => {
    // Make external sendEmail wait cleanly on a barrier so two concurrent requests overlap mid-flight
    let releaseSend!: () => void;
    const inFlightGate = new Promise<void>((resolve) => {
      releaseSend = resolve;
    });
    let notifyEnteredSend!: () => void;
    const enteredSend = new Promise<void>((resolve) => {
      notifyEnteredSend = resolve;
    });

    mockGmailService.sendEmail.mockImplementation(async () => {
      notifyEnteredSend();
      await inFlightGate;
      return { id: "gmail-concurrent-1", threadId: "thr-c1" };
    });

    // Case 1: Concurrent requests sharing same idempotencyKey
    mockGroqCreate
      .mockResolvedValueOnce(sendEmailToolCall("call-c1"))
      .mockResolvedValueOnce({
        choices: [{ message: { content: "Sent once." } }],
      });

    const req1 = agentService.chat(USER_A, "Concurrent same key email", {
      idempotencyKey: "idem-concurrent-001",
    });
    await enteredSend;

    const req2 = agentService.chat(USER_A, "Concurrent same key email", {
      idempotencyKey: "idem-concurrent-001",
    });
    await expect(req2).rejects.toMatchObject({
      statusCode: 409,
      code: "REQUEST_IN_PROGRESS",
    });

    releaseSend();
    const res1 = await req1;
    expect(res1.response).toBe("Sent once.");
    expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(1);

    // Case 2: Concurrent requests with DIFFERENT keys triggering exact same send_email mid-flight
    let releaseSend2!: () => void;
    const gate2 = new Promise<void>((resolve) => {
      releaseSend2 = resolve;
    });
    let notifyEntered2!: () => void;
    const entered2 = new Promise<void>((resolve) => {
      notifyEntered2 = resolve;
    });

    mockGmailService.sendEmail.mockImplementationOnce(async () => {
      notifyEntered2();
      await gate2;
      return { id: "gmail-concurrent-2", threadId: "thr-c2" };
    });

    mockGroqCreate
      .mockResolvedValueOnce(sendEmailToolCall("call-c2a", "race@example.com"))
      .mockResolvedValueOnce(sendEmailToolCall("call-c2b", "race@example.com"))
      .mockResolvedValue({
        choices: [{ message: { content: "Handled cleanly." } }],
      });

    const raceA = agentService.chat(USER_A, "Race email distinct keys A", {
      idempotencyKey: "idem-race-key-a",
    });
    await entered2;

    const raceB = agentService.chat(USER_A, "Race email distinct keys B", {
      idempotencyKey: "idem-race-key-b",
    });

    // Let raceB hit Postgres partial unique index while raceA holds in-flight lock
    await new Promise((r) => setTimeout(r, 80));
    releaseSend2();

    const [outA, outB] = await Promise.all([raceA, raceB]);
    expect(outA.response).toBe("Handled cleanly.");
    expect(outB.response).toBe("Handled cleanly.");
    // Partial unique index guaranteed sendEmail fired ONLY ONCE across both concurrent requests!
    expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(2); // 1 from Case 1 + 1 from Case 2
  });

  it("fails closed when a step is stuck in_progress from a mid-flight crash rather than blindly duplicating", async () => {
    const [crashedRun] = await db
      .insert(agentRunsTable)
      .values({
        userId: USER_A,
        idempotencyKey: "idem-crashed-run-1",
        requestHash: (await import("../agents/agent-execution.store.js")).computeRequestHash(
          "Email crashed@example.com"
        ),
        userMessage: "Email crashed@example.com",
        status: "failed",
      })
      .returning();

    const args = { to: "crashed@example.com", subject: "Hi", body: "Test" };
    const { computeActionHash } = await import("../agents/agent-execution.store.js");
    const actionHash = computeActionHash("send_email", args);

    await db.insert(agentActionExecutionsTable).values({
      runId: crashedRun!.id,
      userId: USER_A,
      stepKey: `send_email:${actionHash}:0`,
      toolName: "send_email",
      category: "email",
      actionHash,
      isSideEffect: true,
      status: "in_progress",
    });

    mockGroqCreate.mockResolvedValueOnce(
      sendEmailToolCall("call-crash", "crashed@example.com", "Hi", "Test")
    );

    const recoveryRes = await agentService.chat(
      USER_A,
      "Email crashed@example.com",
      { idempotencyKey: "idem-crashed-run-1" }
    );

    expect(mockGmailService.sendEmail).not.toHaveBeenCalled();
    expect(recoveryRes.ambiguous).toBe(true);
    expect(recoveryRes.actions[0]?.status).toBe("ambiguous");
    expect(recoveryRes.actions[0]?.summary).toMatch(/uncertain external outcome/i);
  });

  it("enforces strict per-user isolation on idempotency keys and tool authorization", async () => {
    mockGroqCreate
      .mockResolvedValueOnce({ choices: [{ message: { content: "Done for A." } }] })
      .mockResolvedValueOnce({ choices: [{ message: { content: "Done for B." } }] });

    const resA = await agentService.chat(USER_A, "Check summary", {
      idempotencyKey: "shared-client-key-001",
    });
    const resB = await agentService.chat(USER_B, "Check summary", {
      idempotencyKey: "shared-client-key-001",
    });

    expect(resA.response).toBe("Done for A.");
    expect(resB.response).toBe("Done for B.");
    expect(resA.runId).not.toBe(resB.runId);
    expect(resB.deduplicated).toBeUndefined();

    const runsA = await db
      .select()
      .from(agentRunsTable)
      .where(and(eq(agentRunsTable.userId, USER_A)));
    const runsB = await db
      .select()
      .from(agentRunsTable)
      .where(and(eq(agentRunsTable.userId, USER_B)));
    expect(runsA).toHaveLength(1);
    expect(runsB).toHaveLength(1);
  });

  it("enforces Idempotency-Key header validation on HTTP POST /api/agent/chat", async () => {
    const app = serverConfig();
    const server = app.listen(0);
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;
    const token = jwt.sign({ userId: USER_A }, env.JWT_ACCESS_TOKEN_SECRET, {
      expiresIn: "1h",
    });

    try {
      const badHeader = await fetch(`${base}/api/agent/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: `accessToken=${token}`,
          "x-csrf-protection": "1",
          "Idempotency-Key": "short",
        },
        body: JSON.stringify({ message: "Hello" }),
      });
      expect(badHeader.status).toBe(400);

      mockGroqCreate.mockResolvedValueOnce({
        choices: [{ message: { content: "HTTP OK." } }],
      });

      const okRes = await fetch(`${base}/api/agent/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: `accessToken=${token}`,
          "x-csrf-protection": "1",
          "Idempotency-Key": "http-valid-idem-key-1234",
        },
        body: JSON.stringify({ message: "Hello" }),
      });
      expect(okRes.status).toBe(200);
      const okJson = (await okRes.json()) as { response: string; runId: string };
      expect(okJson.response).toBe("HTTP OK.");
      expect(typeof okJson.runId).toBe("string");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("preserves ambiguous state when external provider succeeds but markToolSucceeded DB write fails", async () => {
    const ledgerSpy = vi
      .spyOn(AgentExecutionStore.prototype, "markToolSucceeded")
      .mockRejectedValueOnce(new Error("PostgreSQL connection terminated during commit"));

    try {
      mockGroqCreate.mockResolvedValueOnce(
        sendEmailToolCall("call-db-fail", "alice@example.com", "Contract", "Signed copy")
      );

      const attempt = await agentService.chat(
        USER_A,
        "Email alice@example.com the signed contract",
        { idempotencyKey: "idem-db-write-fail-1" }
      );

      expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(1);
      // LLM loop MUST halt immediately without calling Groq again in the same run
      expect(mockGroqCreate).toHaveBeenCalledTimes(1);
      expect(attempt.ambiguous).toBe(true);
      expect(attempt.actions[0]?.status).toBe("ambiguous");
      expect(attempt.response).toMatch(/uncertain/i);

      const actionRows = await db
        .select()
        .from(agentActionExecutionsTable)
        .where(eq(agentActionExecutionsTable.runId, attempt.runId!));
      expect(actionRows).toHaveLength(1);
      // CRITICAL: must NEVER be downgraded to retryable "failed"
      expect(actionRows[0]?.status).toBe("ambiguous");

      const runRows = await db
        .select()
        .from(agentRunsTable)
        .where(eq(agentRunsTable.id, attempt.runId!));
      expect(runRows[0]?.status).toBe("ambiguous");

      // Retrying with the same idempotencyKey fails closed with 409 ConflictError without re-executing sendEmail
      await expect(
        agentService.chat(USER_A, "Email alice@example.com the signed contract", {
          idempotencyKey: "idem-db-write-fail-1",
        })
      ).rejects.toMatchObject({
        statusCode: 409,
        message: expect.stringMatching(/uncertain state/i),
      });
      expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(1);
    } finally {
      ledgerSpy.mockRestore();
    }
  });

  it("marks provider timeout as ambiguous (non-reclaimable), stops loop, and provides reconciliation guidance", async () => {
    mockGmailService.sendEmail.mockRejectedValueOnce(
      new Error("Request timed out (ETIMEDOUT)")
    );
    mockGroqCreate.mockResolvedValueOnce(
      sendEmailToolCall("call-timeout", "bob@example.com", "Wire", "Details")
    );

    const attempt = await agentService.chat(USER_A, "Email bob@example.com wire details", {
      idempotencyKey: "idem-provider-timeout-1",
    });

    expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(1);
    expect(mockGroqCreate).toHaveBeenCalledTimes(1);
    expect(attempt.ambiguous).toBe(true);
    expect(attempt.actions[0]?.status).toBe("ambiguous");
    expect(attempt.response).toMatch(/Gmail Sent/i);

    const actionRows = await db
      .select()
      .from(agentActionExecutionsTable)
      .where(eq(agentActionExecutionsTable.runId, attempt.runId!));
    expect(actionRows[0]?.status).toBe("ambiguous");

    // Retrying with the same key must NOT reclaim an ambiguous action (fails closed with 409)
    await expect(
      agentService.chat(USER_A, "Email bob@example.com wire details", {
        idempotencyKey: "idem-provider-timeout-1",
      })
    ).rejects.toMatchObject({
      statusCode: 409,
      message: expect.stringMatching(/Gmail Sent/i),
    });
    expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(1);
  });

  it("reclaims definite pre-execution failures safely on retry", async () => {
    mockGmailService.sendEmail
      .mockRejectedValueOnce(new IntegrationNotConnectedError("gmail"))
      .mockResolvedValueOnce({ id: "msg-reclaimed", threadId: "thr-reclaimed" });

    mockGroqCreate
      .mockResolvedValueOnce(
        sendEmailToolCall("call-prefail-1", "carol@example.com", "Hello", "First try")
      )
      .mockRejectedValueOnce(new Error("Groq upstream unavailable"))
      .mockResolvedValueOnce(
        sendEmailToolCall("call-prefail-2", "carol@example.com", "Hello", "First try")
      )
      .mockResolvedValueOnce({
        choices: [{ message: { content: "Sent to Carol after reconnecting Gmail." } }],
      });

    await expect(
      agentService.chat(USER_A, "Email carol@example.com Hello", {
        idempotencyKey: "idem-prefail-retry-1",
      })
    ).rejects.toMatchObject({ statusCode: 503 });

    const retry = await agentService.chat(USER_A, "Email carol@example.com Hello", {
      idempotencyKey: "idem-prefail-retry-1",
    });
    expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(2);
    expect(retry.actions[0]?.status).toBe("success");
    expect(retry.response).toBe("Sent to Carol after reconnecting Gmail.");
  });

  it("does NOT suppress distinct prompts (different requestHash) even when send_email arguments match after partial_success", async () => {
    mockGroqCreate
      .mockResolvedValueOnce(
        sendEmailToolCall("call-prompt-a", "same@example.com", "Standup", "Starting now.")
      )
      .mockRejectedValueOnce(new Error("Groq timeout after first prompt"));

    const promptA = await agentService.chat(
      USER_A,
      "Prompt A: Send standup notice to same@example.com",
      { idempotencyKey: "idem-prompt-a-1" }
    );
    expect(promptA.partialSuccess).toBe(true);
    expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(1);

    mockGroqCreate
      .mockResolvedValueOnce(
        sendEmailToolCall("call-prompt-b", "same@example.com", "Standup", "Starting now.")
      )
      .mockResolvedValueOnce({
        choices: [{ message: { content: "Sent second standup notice." } }],
      });

    const promptB = await agentService.chat(
      USER_A,
      "Prompt B: Actually send that standup notice again to same@example.com",
      { idempotencyKey: "idem-prompt-b-1" }
    );
    expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(2);
    expect(promptB.deduplicated).toBeUndefined();
    expect(promptB.actions[0]?.status).toBe("success");
    expect(promptB.actions[0]?.detail?.deduplicated).toBeUndefined();
  });

  it("serializes concurrent different-key runs for identical requestHash via advisory lock without duplicating external action", async () => {
    let releaseFirstSend!: () => void;
    const firstSendGate = new Promise<void>((resolve) => {
      releaseFirstSend = resolve;
    });
    let notifyFirstSendStarted!: () => void;
    const firstSendStarted = new Promise<void>((resolve) => {
      notifyFirstSendStarted = resolve;
    });

    mockGmailService.sendEmail.mockImplementationOnce(async () => {
      notifyFirstSendStarted();
      await firstSendGate;
      return { id: "msg-concurrent-1", threadId: "thr-1" };
    });

    mockGroqCreate
      .mockResolvedValueOnce(
        sendEmailToolCall("call-conc-1", "team@example.com", "Alert", "Deploy starting")
      )
      .mockResolvedValueOnce(
        sendEmailToolCall("call-conc-2", "team@example.com", "Alert", "Deploy starting")
      )
      .mockResolvedValue({
        choices: [{ message: { content: "Team alerted." } }],
      });

    const run1Promise = agentService.chat(USER_A, "Alert team@example.com about deploy", {
      idempotencyKey: "idem-conc-key-alpha",
    });

    await firstSendStarted;

    // Launch run2 concurrently with a DIFFERENT key but SAME prompt while run1 is mid-send
    const run2Promise = agentService.chat(USER_A, "Alert team@example.com about deploy", {
      idempotencyKey: "idem-conc-key-beta",
    });

    // Give run2 time to enter claimToolExecution and block on pg_advisory_xact_lock / conflict check
    await new Promise((r) => setTimeout(r, 80));
    releaseFirstSend();

    const [res1, res2] = await Promise.all([run1Promise, run2Promise]);

    expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(1);
    expect(res1.actions[0]?.status).toBe("success");
    // run2 either waits/reuses completed step OR hits in-flight conflict guard — never double-sends
    expect(["success", "error"]).toContain(res2.actions[0]?.status);
    if (res2.actions[0]?.status === "success") {
      expect(res2.actions[0]?.detail?.deduplicated).toBe(true);
    } else {
      expect(res2.actions[0]?.summary).toMatch(/already executing concurrently|already running|in progress/i);
    }
  });

  it("isolates cross-user executions even when idempotencyKey, requestHash, and actionHash are identical", async () => {
    mockGroqCreate
      .mockResolvedValueOnce(
        sendEmailToolCall("call-user-a", "target@example.com", "Sync", "Hello")
      )
      .mockRejectedValueOnce(new Error("Groq timeout for User A"))
      .mockResolvedValueOnce(
        sendEmailToolCall("call-user-b", "target@example.com", "Sync", "Hello")
      )
      .mockResolvedValueOnce({
        choices: [{ message: { content: "Sent for User B." } }],
      });

    const resA = await agentService.chat(USER_A, "Email target@example.com Sync", {
      idempotencyKey: "idem-cross-user-same-key",
    });
    expect(resA.partialSuccess).toBe(true);

    const resB = await agentService.chat(USER_B, "Email target@example.com Sync", {
      idempotencyKey: "idem-cross-user-same-key",
    });
    expect(resB.actions[0]?.status).toBe("success");
    expect(resB.actions[0]?.detail?.deduplicated).toBeUndefined();
    expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(2);
    expect(mockGmailService.sendEmail).toHaveBeenNthCalledWith(1, USER_A, {
      to: "target@example.com",
      subject: "Sync",
      body: "Hello",
    });
    expect(mockGmailService.sendEmail).toHaveBeenNthCalledWith(2, USER_B, {
      to: "target@example.com",
      subject: "Sync",
      body: "Hello",
    });
  });
});
