"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingState } from "@/components/ui/loading-state";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Button } from "@/components/ui/button";

import { EmailList } from "@/components/email/email-list";

import { getEmails } from "@/lib/api/email";
import { isIntegrationAuthError } from "@/lib/api/client";
import { getIntegrations } from "@/lib/api/integrations";
import { Email } from "@/types/email";
import { Mail, ArrowRight } from "lucide-react";

export default function InboxPage() {
  const router = useRouter();

  const [emails, setEmails] = useState<Email[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [notConnected, setNotConnected] = useState(false);

  const loadEmails = useCallback(async (withSpinner = false) => {
    try {
      setError(null);
      if (withSpinner) setLoading(true);
      const { integrations } = await getIntegrations();

      const gmail = integrations.find((i) => i.provider === "gmail");

      if (!gmail?.connected || gmail.reconnectRequired) {
        setNotConnected(true);
        return;
      }

      setNotConnected(false);
      const data = await getEmails();
      setEmails(data.emails);
    } catch (err) {
      if (isIntegrationAuthError(err)) {
        setNotConnected(true);
      } else {
        setError(err);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadEmails(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadEmails]);

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-6">
        <PageHeader
          title="Inbox"
          description="Quick view of your recent Gmail threads."
          actions={
            <Button variant="outline" onClick={() => router.push("/mail")}>
              Open Full Mail
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          }
        />

        {loading ? (
          <LoadingState variant="list" label="Loading inbox..." />
        ) : notConnected ? (
          <EmptyState
            icon={Mail}
            title="Gmail not connected"
            description="Connect your Gmail account in Settings to view your inbox."
          >
            <Button onClick={() => router.push("/settings")}>
              Go to Settings
            </Button>
          </EmptyState>
        ) : error ? (
          <ErrorState
            error={error}
            onRetry={() => void loadEmails(true)}
          />
        ) : emails.length === 0 ? (
          <EmptyState
            icon={Mail}
            title="No emails"
            description="Your inbox is empty."
          >
            <Button variant="outline" onClick={() => void loadEmails(true)}>
              Refresh Inbox
            </Button>
          </EmptyState>
        ) : (
          <EmailList emails={emails} />
        )}
      </div>
    </AppShell>
  );
}
