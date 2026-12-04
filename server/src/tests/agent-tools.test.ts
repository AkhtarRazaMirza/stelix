import { describe, expect, it, vi, beforeEach } from "vitest";

import {
  getString,
  getRequiredString,
  getEmail,
  getRequiredEmail,
  getEmailList,
  getIsoDateTime,
  getRequiredIsoDateTime,
  ToolArgumentError,
} from "../agents/tools/tool-helpers.js";
import { createGmailTools } from "../agents/tools/gmail.tool.js";
import { createCalendarTools } from "../agents/tools/calendar.tool.js";
import { createSearchTool } from "../agents/tools/search.tool.js";
import type { GmailService } from "../services/gmail.service.js";
import type { CalendarService } from "../services/calendar.service.js";

describe("tool-helpers", () => {
  describe("getString and getRequiredString", () => {
    it("extracts and trims valid strings", () => {
      expect(getString({ name: "  Alice  " }, "name")).toBe("Alice");
    });

    it("returns undefined for non-strings or empty strings", () => {
      expect(getString({ name: 123 }, "name")).toBeUndefined();
      expect(getString({ name: "   " }, "name")).toBeUndefined();
      expect(getString({}, "name")).toBeUndefined();
    });

    it("throws ToolArgumentError for missing required strings", () => {
      expect(() => getRequiredString({}, "name")).toThrow(ToolArgumentError);
      expect(() => getRequiredString({ name: "   " }, "name")).toThrow(
        'Missing required parameter "name".'
      );
    });
  });

  describe("getEmail and getRequiredEmail", () => {
    it("normalizes and lowercases valid email", () => {
      expect(getEmail({ to: "  User@Example.COM  " }, "to")).toBe("user@example.com");
    });

    it("throws ToolArgumentError on malformed email", () => {
      expect(() => getEmail({ to: "not-an-email" }, "to")).toThrow(
        '"to" must be a valid email address.'
      );
      expect(() => getRequiredEmail({}, "to")).toThrow(
        'Missing required email parameter "to".'
      );
    });
  });

  describe("getEmailList", () => {
    it("parses array of emails, deduplicates and lowercases", () => {
      const list = getEmailList(
        { attendees: ["A@b.com", "b@b.com", "a@b.com"] },
        "attendees"
      );
      expect(list).toEqual(["a@b.com", "b@b.com"]);
    });

    it("parses comma-separated string of emails", () => {
      const list = getEmailList(
        { attendees: "one@test.com, two@test.com" },
        "attendees"
      );
      expect(list).toEqual(["one@test.com", "two@test.com"]);
    });

    it("throws ToolArgumentError if any entry is invalid", () => {
      expect(() =>
        getEmailList({ attendees: ["valid@test.com", "invalid"] }, "attendees")
      ).toThrow(ToolArgumentError);
    });
  });

  describe("getIsoDateTime and getRequiredIsoDateTime", () => {
    it("converts parseable date string to canonical ISO string", () => {
      const date = "2026-08-15T10:00:00Z";
      expect(getIsoDateTime({ start: date }, "start")).toBe(
        new Date(date).toISOString()
      );
    });

    it("throws ToolArgumentError on unparseable date", () => {
      expect(() => getIsoDateTime({ start: "not-a-date" }, "start")).toThrow(
        ToolArgumentError
      );
      expect(() => getRequiredIsoDateTime({}, "start")).toThrow(
        'Missing required date-time parameter "start".'
      );
    });
  });
});

describe("agent tools", () => {
  const USER_ID = "user-test-uuid";

  let mockGmailService: Partial<GmailService>;
  let mockCalendarService: Partial<CalendarService>;

  beforeEach(() => {
    mockGmailService = {
      sendEmail: vi.fn().mockResolvedValue({ id: "email-1", threadId: "thread-1" }),
      searchEmails: vi.fn().mockResolvedValue({
        emails: [{ id: "m1", from: "test@example.com", subject: "Hi", snippet: "Hello", receivedAt: "2026-08-01" }],
      }),
      getInbox: vi.fn().mockResolvedValue({
        emails: [{ id: "m1", from: "test@example.com", subject: "Hi", snippet: "Hello", receivedAt: "2026-08-01", isRead: false }],
      }),
      getEmail: vi.fn().mockResolvedValue({
        id: "m1",
        from: "test@example.com",
        to: "me@example.com",
        subject: "Hi",
        body: "Full message content",
        receivedAt: "2026-08-01",
      }),
    };

    mockCalendarService = {
      createEvent: vi.fn().mockResolvedValue({
        id: "evt-1",
        title: "Sprint Review",
        startTime: "2026-08-15T10:00:00.000Z",
        endTime: "2026-08-15T11:00:00.000Z",
        attendees: [{ email: "team@example.com" }],
        htmlLink: "https://calendar.google.com/evt-1",
      }),
      updateEvent: vi.fn().mockResolvedValue({
        id: "evt-1",
        title: "Updated Sprint Review",
        startTime: "2026-08-15T10:00:00.000Z",
        endTime: "2026-08-15T11:00:00.000Z",
        attendees: [{ email: "team@example.com" }],
      }),
      deleteEvent: vi.fn().mockResolvedValue(undefined),
      listEvents: vi.fn().mockResolvedValue({
        events: [{ id: "evt-1", title: "Meeting", startTime: "2026-08-15T10:00:00.000Z", endTime: "2026-08-15T11:00:00.000Z", attendeeCount: 1 }],
      }),
      searchEvents: vi.fn().mockResolvedValue({
        events: [{ id: "evt-1", title: "Sprint", startTime: "2026-08-15T10:00:00.000Z", endTime: "2026-08-15T11:00:00.000Z", attendeeCount: 1 }],
      }),
      getEvent: vi.fn().mockResolvedValue({
        id: "evt-1",
        title: "Sprint Review",
        startTime: "2026-08-15T10:00:00.000Z",
        endTime: "2026-08-15T11:00:00.000Z",
        attendees: [{ email: "existing@example.com" }],
      }),
    };
  });

  describe("gmail tools", () => {
    it("send_email validates inputs and calls gmailService.sendEmail with user id", async () => {
      const tools = createGmailTools(mockGmailService as GmailService);
      const sendTool = tools.find((t) => t.name === "send_email")!;

      const result = await sendTool.execute(USER_ID, {
        to: "colleague@example.com",
        subject: "Project Update",
        body: "Here is the update.",
      });

      expect(mockGmailService.sendEmail).toHaveBeenCalledWith(USER_ID, {
        to: "colleague@example.com",
        subject: "Project Update",
        body: "Here is the update.",
      });
      expect(result.status).toBe("success");
      expect(result.summary).toContain("Email sent to colleague@example.com");
    });

    it("search_emails queries user inbox", async () => {
      const tools = createGmailTools(mockGmailService as GmailService);
      const searchTool = tools.find((t) => t.name === "search_emails")!;

      const result = await searchTool.execute(USER_ID, { query: "invoice" });

      expect(mockGmailService.searchEmails).toHaveBeenCalledWith(USER_ID, "invoice");
      expect(result.status).toBe("success");
      expect(result.data.count).toBe(1);
    });
  });

  describe("calendar tools", () => {
    it("create_calendar_event validates dates and calculates default end time if omitted", async () => {
      const tools = createCalendarTools(mockCalendarService as CalendarService);
      const createTool = tools.find((t) => t.name === "create_calendar_event")!;

      const result = await createTool.execute(USER_ID, {
        title: "Sprint Review",
        startTime: "2026-08-15T10:00:00.000Z",
        attendees: ["team@example.com"],
      });

      expect(mockCalendarService.createEvent).toHaveBeenCalledWith(
        USER_ID,
        expect.objectContaining({
          title: "Sprint Review",
          startTime: "2026-08-15T10:00:00.000Z",
          endTime: "2026-08-15T11:00:00.000Z",
          attendees: ["team@example.com"],
        }),
        true
      );
      expect(result.status).toBe("success");
    });

    it("create_calendar_event rejects end time before start time", async () => {
      const tools = createCalendarTools(mockCalendarService as CalendarService);
      const createTool = tools.find((t) => t.name === "create_calendar_event")!;

      await expect(
        createTool.execute(USER_ID, {
          title: "Invalid Event",
          startTime: "2026-08-15T10:00:00.000Z",
          endTime: "2026-08-15T09:00:00.000Z",
        })
      ).rejects.toThrow("End time must be after start time.");
    });

    it("delete_calendar_event calls deleteEvent on calendarService", async () => {
      const tools = createCalendarTools(mockCalendarService as CalendarService);
      const deleteTool = tools.find((t) => t.name === "delete_calendar_event")!;

      const result = await deleteTool.execute(USER_ID, { eventId: "evt-1" });

      expect(mockCalendarService.deleteEvent).toHaveBeenCalledWith(USER_ID, "evt-1");
      expect(result.status).toBe("success");
    });
  });

  describe("search_all tool", () => {
    it("executes unified search over Gmail and Calendar concurrently", async () => {
      const searchTool = createSearchTool(
        mockGmailService as GmailService,
        mockCalendarService as CalendarService
      );

      const result = await searchTool.execute(USER_ID, { query: "sprint" });

      expect(mockGmailService.searchEmails).toHaveBeenCalledWith(USER_ID, "sprint");
      expect(mockCalendarService.searchEvents).toHaveBeenCalledWith(USER_ID, "sprint");
      expect(result.status).toBe("success");
      expect(result.data.emails.length).toBe(1);
      expect(result.data.events.length).toBe(1);
    });
  });
});
