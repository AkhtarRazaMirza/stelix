import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetGroqClient } = vi.hoisted(() => ({
  mockGetGroqClient: vi.fn(),
}));

vi.mock("../config/ai.js", () => ({
  getGroqClient: mockGetGroqClient,
}));

import { AgentService } from "../agents/agent.service.js";
import type { AgentExecutionStore } from "../agents/agent-execution.store.js";
import { AppError, IntegrationNotConnectedError } from "../errors/app.errors.js";
import type { CalendarService } from "../services/calendar.service.js";
import type { GmailService } from "../services/gmail.service.js";
import type { ProductivityService } from "../services/productivity/productivity.service.js";

function createMockExecutionStore() {
  const store = {
    loadHistory: vi.fn().mockResolvedValue([]),
    beginOrResumeRun: vi.fn().mockResolvedValue({
      kind: "acquired",
      run: {
        id: "run-1",
        userId: "user-1",
        idempotencyKey: "key-1",
        requestHash: "hash-1",
        userMessage: "Check my tasks",
        status: "in_progress",
        assistantResponse: null,
        errorCode: null,
      },
      priorActions: [],
      resumedFromPartial: false,
    }),
    getExecutionsForRun: vi.fn().mockResolvedValue([]),
    claimToolExecution: vi.fn().mockResolvedValue({
      kind: "execute",
      executionId: "exec-1",
    }),
    markToolSucceeded: vi.fn().mockResolvedValue(undefined),
    markToolFailed: vi.fn().mockResolvedValue(undefined),
    markToolAmbiguous: vi.fn().mockResolvedValue(undefined),
    completeRun: vi.fn().mockResolvedValue(undefined),
    markPartialSuccess: vi.fn().mockResolvedValue(undefined),
    markRunAmbiguous: vi.fn().mockResolvedValue(undefined),
    markRunFailed: vi.fn().mockResolvedValue(undefined),
  };
  return store;
}

describe("AgentService persistence & failure isolation (unit)", () => {
  let mockStore: ReturnType<typeof createMockExecutionStore>;
  let mockGmailService: Partial<GmailService>;
  let service: AgentService;

  beforeEach(() => {
    vi.clearAllMocks();
    mockStore = createMockExecutionStore();
    mockGmailService = {
      sendEmail: vi.fn().mockResolvedValue({ id: "msg-1", threadId: "thr-1" }),
    };
    service = new AgentService(
      mockGmailService as GmailService,
      {} as CalendarService,
      {} as ProductivityService,
      mockStore as unknown as AgentExecutionStore
    );
  });

  it("completes cleanly when AI responds without side effects", async () => {
    mockGetGroqClient.mockReturnValue({
      chat: {
        completions: {
          create: vi.fn().mockResolvedValue({
            choices: [{ message: { content: "All tasks are on track." } }],
          }),
        },
      },
    });

    const result = await service.chat("user-1", "Check my tasks");
    expect(result.response).toBe("All tasks are on track.");
    expect(result.actions).toEqual([]);
    expect(mockStore.completeRun).toHaveBeenCalledTimes(1);
    expect(mockStore.markPartialSuccess).not.toHaveBeenCalled();
  });

  it("propagates AI_NOT_CONFIGURED (503) and marks run failed without saving chat turns", async () => {
    mockGetGroqClient.mockImplementation(() => {
      throw new AppError(
        "AI service is not configured (missing GROQ_API_KEY).",
        503,
        "AI_NOT_CONFIGURED"
      );
    });

    await expect(service.chat("user-1", "Show my tasks")).rejects.toMatchObject({
      statusCode: 503,
      code: "AI_NOT_CONFIGURED",
    });

    expect(mockStore.markRunFailed).toHaveBeenCalledWith({
      runId: "run-1",
      userId: "user-1",
      errorCode: "AI_NOT_CONFIGURED",
    });
    expect(mockStore.completeRun).not.toHaveBeenCalled();
  });

  it("maps provider timeouts and errors before any tool runs to 503 AI_SERVICE_ERROR", async () => {
    mockGetGroqClient.mockReturnValue({
      chat: {
        completions: {
          create: vi
            .fn()
            .mockRejectedValueOnce(new Error("Request timed out after 30000ms"))
            .mockRejectedValueOnce(new Error("Groq upstream 502 Bad Gateway")),
        },
      },
    });

    await expect(service.chat("user-1", "First try")).rejects.toMatchObject({
      statusCode: 503,
      code: "AI_SERVICE_ERROR",
    });
    await expect(service.chat("user-1", "Second try")).rejects.toMatchObject({
      statusCode: 503,
      code: "AI_SERVICE_ERROR",
    });

    expect(mockStore.completeRun).not.toHaveBeenCalled();
    expect(mockStore.markRunFailed).toHaveBeenCalledTimes(2);
  });

  it("returns honest partial success instead of 503 when send_email succeeds before subsequent Groq timeout", async () => {
    const createMock = vi
      .fn()
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: "",
              tool_calls: [
                {
                  id: "tc-1",
                  function: {
                    name: "send_email",
                    arguments: JSON.stringify({
                      to: "john@example.com",
                      subject: "Running late",
                      body: "Be there in 10 minutes.",
                    }),
                  },
                },
              ],
            },
          },
        ],
      })
      .mockRejectedValueOnce(new Error("Request timed out after 30000ms"));

    mockGetGroqClient.mockReturnValue({
      chat: { completions: { create: createMock } },
    });

    const result = await service.chat(
      "user-1",
      "Email john@example.com that I am running late"
    );

    expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(1);
    expect(mockStore.markToolSucceeded).toHaveBeenCalledTimes(1);
    expect(mockStore.markPartialSuccess).toHaveBeenCalledTimes(1);
    expect(mockStore.markRunFailed).not.toHaveBeenCalled();

    expect(result.partialSuccess).toBe(true);
    expect(result.actions).toHaveLength(1);
    expect(result.actions[0]).toMatchObject({
      tool: "send_email",
      status: "success",
      summary: "Email sent to john@example.com",
    });
    expect(result.response).toMatch(/Completed 1 action/i);
    expect(result.response).toMatch(/will not be duplicated/i);
  });

  it("propagates DB persistence error cleanly if completeRun fails", async () => {
    mockGetGroqClient.mockReturnValue({
      chat: {
        completions: {
          create: vi.fn().mockResolvedValue({
            choices: [{ message: { content: "Completed." } }],
          }),
        },
      },
    });
    mockStore.completeRun.mockRejectedValueOnce(new Error("DB write failed"));

    await expect(service.chat("user-1", "Save this")).rejects.toThrow(
      "DB write failed"
    );
  });

  it("converts IntegrationNotConnectedError cleanly", async () => {
    mockGetGroqClient.mockImplementation(() => {
      throw new IntegrationNotConnectedError("gmail");
    });

    const result = await service.chat("user-1", "Check my email");
    expect(result.response).toMatch(/gmail/i);
    expect(mockStore.completeRun).toHaveBeenCalledTimes(1);
  });

  it("never marks external success as failed when markToolSucceeded fails, halts loop, and returns ambiguous", async () => {
    const createMock = vi.fn().mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: "",
            tool_calls: [
              {
                id: "tc-ledger-fail",
                function: {
                  name: "send_email",
                  arguments: JSON.stringify({
                    to: "john@example.com",
                    subject: "Invoice",
                    body: "Attached.",
                  }),
                },
              },
            ],
          },
        },
      ],
    });
    mockGetGroqClient.mockReturnValue({
      chat: { completions: { create: createMock } },
    });
    mockStore.markToolSucceeded.mockRejectedValueOnce(
      new Error("PostgreSQL connection dropped")
    );

    const result = await service.chat("user-1", "Send invoice email");

    expect(mockGmailService.sendEmail).toHaveBeenCalledTimes(1);
    expect(mockStore.markToolFailed).not.toHaveBeenCalled();
    expect(mockStore.markToolAmbiguous).toHaveBeenCalledTimes(1);
    expect(mockStore.markRunAmbiguous).toHaveBeenCalledTimes(1);
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(result.ambiguous).toBe(true);
    expect(result.actions[0]?.status).toBe("ambiguous");
  });

  it("treats side-effecting provider timeouts as ambiguous, not failed, and halts loop", async () => {
    const createMock = vi.fn().mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: "",
            tool_calls: [
              {
                id: "tc-timeout",
                function: {
                  name: "send_email",
                  arguments: JSON.stringify({
                    to: "john@example.com",
                    subject: "Status",
                    body: "Ping",
                  }),
                },
              },
            ],
          },
        },
      ],
    });
    mockGetGroqClient.mockReturnValue({
      chat: { completions: { create: createMock } },
    });
    (mockGmailService.sendEmail as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("Request timed out (ETIMEDOUT)")
    );

    const result = await service.chat("user-1", "Send status email");

    expect(mockStore.markToolFailed).not.toHaveBeenCalled();
    expect(mockStore.markToolAmbiguous).toHaveBeenCalledTimes(1);
    expect(mockStore.markRunAmbiguous).toHaveBeenCalledTimes(1);
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(result.ambiguous).toBe(true);
    expect(result.actions[0]?.status).toBe("ambiguous");
  });

  it("marks definite pre-execution errors (IntegrationNotConnectedError) as failed cleanly", async () => {
    const createMock = vi
      .fn()
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: "",
              tool_calls: [
                {
                  id: "tc-pre-fail",
                  function: {
                    name: "send_email",
                    arguments: JSON.stringify({
                      to: "john@example.com",
                      subject: "Hi",
                      body: "Hello",
                    }),
                  },
                },
              ],
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        choices: [{ message: { content: "Connect Gmail first." } }],
      });
    mockGetGroqClient.mockReturnValue({
      chat: { completions: { create: createMock } },
    });
    (mockGmailService.sendEmail as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new IntegrationNotConnectedError("gmail")
    );

    const result = await service.chat("user-1", "Email john");

    expect(mockStore.markToolFailed).toHaveBeenCalledTimes(1);
    expect(mockStore.markToolAmbiguous).not.toHaveBeenCalled();
    expect(mockStore.completeRun).toHaveBeenCalledTimes(1);
    expect(result.ambiguous).toBeUndefined();
    expect(result.actions[0]?.status).toBe("error");
  });
});
