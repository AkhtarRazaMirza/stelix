import { getGroqClient } from "../config/ai.js";
import { logger } from "../config/logger.js";
import { IntegrationRepository } from "../repositories/integration.repository.js";
import { CorsairService } from "./corsair.service.js";
import { EmailService, type MappedEmail } from "./email.service.js";
import { CalendarService } from "./calendar.service.js";

const SUMMARY_CACHE_TTL_MS = 3 * 60_000;
const MAX_SUMMARY_CACHE_SIZE = 500;
const aiSummaryCache = new Map<string, { summary: string; fetchedAt: number; signature: string }>();

function pruneSummaryCache() {
  const now = Date.now();
  for (const [key, entry] of aiSummaryCache.entries()) {
    if (now - entry.fetchedAt >= SUMMARY_CACHE_TTL_MS) {
      aiSummaryCache.delete(key);
    }
  }
  if (aiSummaryCache.size > MAX_SUMMARY_CACHE_SIZE) {
    const firstKey = aiSummaryCache.keys().next().value;
    if (firstKey !== undefined) aiSummaryCache.delete(firstKey);
  }
}

export class DashboardService {
  constructor(
    private readonly emailService = new EmailService(),
    private readonly calendarService = new CalendarService(),
    private readonly integrationRepository = new IntegrationRepository(),
    private readonly corsairService = new CorsairService()
  ) { }

  async getDashboardData(userId: string) {
    logger.info("Building dashboard data", { userId });

    const dashboardStart = Date.now();

    const integrationsStart = Date.now();
    const integrations =
      await this.integrationRepository.getByUserId(userId);
    logger.info("[perf] integrations query", {
      userId,
      ms: Date.now() - integrationsStart,
    });

    const hasGmailRow = integrations.some(
      (integration) => integration.provider === "gmail"
    );
    const hasCalendarRow = integrations.some(
      (integration) => integration.provider === "googlecalendar"
    );

    const [gmailReconnect, calendarReconnect] = await Promise.all([
      hasGmailRow
        ? this.corsairService.isReconnectRequired(userId, "gmail")
        : Promise.resolve(false),
      hasCalendarRow
        ? this.corsairService.isReconnectRequired(userId, "googlecalendar")
        : Promise.resolve(false),
    ]);

    const hasGmail = hasGmailRow && !gmailReconnect;
    const hasCalendar = hasCalendarRow && !calendarReconnect;

    const fetchEmails = async (): Promise<MappedEmail[]> => {
      if (!hasGmail) return [];
      const emailsStart = Date.now();
      const res = await this.emailService.getEmails(userId);
      logger.info("[perf] email fetch", {
        userId,
        ms: Date.now() - emailsStart,
        emailCount: res.length,
      });
      return res;
    };

    const fetchEvents = async () => {
      if (!hasCalendar) return [];
      const eventsStart = Date.now();
      const res = await this.calendarService.getUpcomingEvents(userId);
      logger.info("[perf] calendar fetch", {
        userId,
        ms: Date.now() - eventsStart,
        eventCount: res.length,
      });
      return res;
    };

    const [emailResult, eventResult] = await Promise.allSettled([
      fetchEmails(),
      fetchEvents(),
    ]);

    const emails =
      emailResult.status === "fulfilled"
        ? emailResult.value
        : (logger.warn("Dashboard email fetch failed, returning empty fallback", {
            userId,
            error:
              emailResult.reason instanceof Error
                ? emailResult.reason.message
                : String(emailResult.reason),
          }),
          []);

    const events =
      eventResult.status === "fulfilled"
        ? eventResult.value
        : (logger.warn("Dashboard calendar fetch failed, returning empty fallback", {
            userId,
            error:
              eventResult.reason instanceof Error
                ? eventResult.reason.message
                : String(eventResult.reason),
          }),
          []);

    const aiSummaryStart = Date.now();
    let aiSummary = "Connect Gmail to receive AI summaries.";
    if (hasGmail) {
      try {
        aiSummary = await this.getAISummary(userId, emails);
      } catch (error) {
        logger.warn("Dashboard AI summary failed, returning fallback", {
          userId,
          error: error instanceof Error ? error.message : String(error),
        });
        aiSummary =
          emails.length > 0
            ? "AI summary is temporarily unavailable. Check your recent emails below."
            : "No emails found.";
      }
    }
    logger.info("[perf] ai summary generation", {
      userId,
      ms: Date.now() - aiSummaryStart,
    });

    logger.info("[perf] dashboard total", {
      userId,
      ms: Date.now() - dashboardStart,
    });

    return {
      emailCount: emails.length,
      meetingCount: events.length,
      integrationCount: integrations.length,
      aiSummary,
      recentEmails: emails.slice(0, 5),
      upcomingEvents: events.slice(0, 5),
    };
  }

  private async getAISummary(userId: string, emails: MappedEmail[]) {
    if (emails.length === 0) {
      return "No emails found.";
    }

    const signature = emails.slice(0, 10).map((e) => e.id).join(",");
    const cached = aiSummaryCache.get(userId);

    if (
      cached &&
      cached.signature === signature &&
      Date.now() - cached.fetchedAt < SUMMARY_CACHE_TTL_MS
    ) {
      logger.info("Serving cached dashboard AI summary", { userId });
      return cached.summary;
    }

    logger.info("Generating dashboard AI summary", {
      userId,
      emailCount: emails.length,
    });

    const groq = getGroqClient();

    const emailContext = emails
      .slice(0, 10)
      .map(
        (email) =>
          `From: ${email.from}\nSubject: ${email.subject}\nSnippet: ${email.snippet}`
      )
      .join("\n");

    const response = await groq.chat.completions.create({
      model: "openai/gpt-oss-20b",
      messages: [
        {
          role: "system",
          content: `
You are an executive assistant creating a dashboard briefing.

Rules:
- Return only bullet points
- Maximum 3 bullet points
- Maximum 12 words per bullet
- Focus on urgent emails
- Focus on action items
- Focus on meetings or deadlines
- Ignore promotions
- Ignore newsletters
- Ignore marketing emails
`,
        },
        {
          role: "user",
          content: emailContext,
        },
      ],
    });

    const summary = response.choices?.[0]?.message?.content ?? "";

    if (summary) {
      pruneSummaryCache();
      aiSummaryCache.set(userId, {
        summary,
        fetchedAt: Date.now(),
        signature,
      });
    }

    return summary;
  }
}
