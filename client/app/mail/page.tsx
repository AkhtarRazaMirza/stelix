"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PenSquare, RefreshCw, Loader2, ArrowLeft } from "lucide-react";

import dynamic from "next/dynamic";

import { AppShell } from "@/components/layout/app-shell";
import { SearchBar } from "@/components/mail/search-bar";
import { InboxPanel } from "@/components/mail/inbox-panel";
import { EmailViewer } from "@/components/mail/email-viewer";
import { MailLoadingState } from "@/components/mail/loading-state";
import { MailEmptyState } from "@/components/mail/empty-state";
import { MailErrorState } from "@/components/mail/error-state";
import { Button } from "@/components/ui/button";
import { StatusBanner } from "@/components/ui/status-banner";

const ComposeEmailModal = dynamic(
  () => import("@/components/mail/compose-email-modal").then((m) => m.ComposeEmailModal),
  { ssr: false }
);

import {
  getInbox,
  getSentEmails,
  searchEmails,
  getEmail,
  refreshInbox,
} from "@/lib/api/gmail";
import { getIntegrations } from "@/lib/api/integrations";
import { ApiError, isIntegrationAuthError } from "@/lib/api/client";
import { normalizeReplyRecipient } from "@/lib/reply-recipient";
import type { EmailDetail, EmailSummary, MailView } from "@/types/gmail";

type ListState =
  | "loading"
  | "ready"
  | "error"
  | "not-connected"
  | "reconnect-required";

export default function MailPage() {
  const router = useRouter();

  const [view, setView] = useState<MailView>("inbox");
  const [emails, setEmails] = useState<EmailSummary[]>([]);
  const [listState, setListState] = useState<ListState>("loading");
  const [searching, setSearching] = useState(false);

  const [selected, setSelected] = useState<EmailDetail | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  const [refreshing, setRefreshing] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState("");
  const [composeSubject, setComposeSubject] = useState("");
  const [sentNotice, setSentNotice] = useState(false);

  useEffect(() => {
    if (!sentNotice) return;
    const timer = setTimeout(() => setSentNotice(false), 4000);
    return () => clearTimeout(timer);
  }, [sentNotice]);

  const loadList = useCallback(async (target: MailView) => {
    try {
      setSelected(null);
      setSelectedId(null);

      const integrationsRes = await getIntegrations();
      const gmail = integrationsRes.integrations.find(
        (item) => item.provider === "gmail"
      );

      if (gmail?.reconnectRequired) {
        setListState("reconnect-required");
        return;
      }

      if (!gmail?.connected) {
        setListState("not-connected");
        return;
      }

      const mailRes =
        target === "inbox" ? await getInbox() : await getSentEmails();
      setEmails(mailRes.emails);
      setListState("ready");
    } catch (err) {
      setListState(isIntegrationAuthError(err) ? "reconnect-required" : "error");
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    async function fetchMail() {
      if (!ignore) {
        await loadList("inbox");
      }
    }
    fetchMail();
    return () => {
      ignore = true;
    };
  }, [loadList]);

  function handleViewChange(next: MailView) {
    if (next === view) {
      return;
    }
    setView(next);
    setListState("loading");
    void loadList(next);
  }

  const handleSelect = useCallback(async (email: EmailSummary) => {
    setSelectedId(email.id);
    setDetailLoading(true);
    setDetailError("");

    try {
      const { email: detail } = await getEmail(email.id);
      setSelected(detail);
    } catch (error) {
      setDetailError(
        error instanceof ApiError
          ? error.message
          : "Failed to load this email."
      );
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const handleSearch = useCallback(async (query: string) => {
    setSearching(true);
    setListState("loading");
    setSelected(null);
    setSelectedId(null);

    try {
      const data = await searchEmails(query);
      setEmails(data.emails);
      setListState("ready");
    } catch {
      setListState("error");
    } finally {
      setSearching(false);
    }
  }, []);

  const handleClearSearch = useCallback(() => {
    if (view === "inbox") {
      void loadList("inbox");
    }
  }, [view, loadList]);

  async function handleRefresh() {
    if (listState === "not-connected") return;
    setRefreshing(true);

    try {
      const data = await refreshInbox();
      setEmails(data.emails);
      setListState("ready");
    } catch {
      setListState("error");
    } finally {
      setRefreshing(false);
    }
  }

  function handleReply(email: EmailDetail) {
    setComposeTo(normalizeReplyRecipient(email.from));
    setComposeSubject(
      email.subject.startsWith("Re:") ? email.subject : `Re: ${email.subject}`
    );
    setComposeOpen(true);
  }

  function openCompose() {
    setComposeTo("");
    setComposeSubject("");
    setComposeOpen(true);
  }

  return (
    <AppShell>
      <div className="mx-auto flex h-[calc(100dvh-7.5rem)] min-h-[480px] max-w-7xl flex-col gap-4">
        {sentNotice && (
          <StatusBanner tone="success">
            Email sent successfully.
          </StatusBanner>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Mail folder"
            className="inline-flex items-center gap-1 rounded-xl border border-border bg-card p-1"
          >
            <button
              type="button"
              aria-pressed={view === "inbox"}
              onClick={() => handleViewChange("inbox")}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                view === "inbox"
                  ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
                  : "border border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Inbox
            </button>

            <button
              type="button"
              aria-pressed={view === "sent"}
              onClick={() => handleViewChange("sent")}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                view === "sent"
                  ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
                  : "border border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Sent
            </button>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleRefresh}
              disabled={
                refreshing ||
                listState === "loading" ||
                listState === "not-connected" ||
                listState === "reconnect-required"
              }
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Refresh
            </Button>

            <Button
              type="button"
              onClick={openCompose}
              disabled={
                listState === "not-connected" ||
                listState === "reconnect-required"
              }
            >
              <PenSquare className="h-4 w-4" aria-hidden="true" />
              Compose
            </Button>
          </div>
        </div>

        {view === "inbox" &&
          listState !== "not-connected" &&
          listState !== "reconnect-required" && (
          <SearchBar
            onSearch={handleSearch}
            onClear={handleClearSearch}
            searching={searching}
          />
        )}

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 md:grid-cols-[340px_1fr] lg:grid-cols-[380px_1fr]">
          {/* List panel — hidden on mobile when an email is open */}
          <div
            className={`min-h-0 overflow-y-auto rounded-xl border border-border bg-card ${
              selected || detailLoading ? "hidden md:block" : "block"
            }`}
          >
            {listState === "loading" ? (
              <MailLoadingState />
            ) : listState === "not-connected" || listState === "reconnect-required" ? (
              <MailEmptyState
                title={
                  listState === "reconnect-required"
                    ? "Gmail needs reconnection"
                    : "No connected Gmail account"
                }
                description={
                  listState === "reconnect-required"
                    ? "Your Gmail authorization expired or was revoked. Reconnect in Settings to restore your mail."
                    : "Connect Gmail in Settings to read, search, and send emails."
                }
              >
                <Button onClick={() => router.push("/settings")}>
                  {listState === "reconnect-required"
                    ? "Reconnect in Settings"
                    : "Go to Settings"}
                </Button>
              </MailEmptyState>
            ) : listState === "error" ? (
              <MailErrorState
                title="Unable to load mail"
                description="Something went wrong while loading your messages."
                onRetry={() => loadList(view)}
              />
            ) : emails.length === 0 ? (
              <MailEmptyState
                title="No emails found"
                description={
                  view === "inbox"
                    ? "Your inbox is empty or no messages matched your search."
                    : "You have no sent emails yet."
                }
              />
            ) : (
              <InboxPanel
                emails={emails}
                selectedId={selectedId}
                onSelect={handleSelect}
              />
            )}
          </div>

          {/* Viewer panel — full screen on mobile when email is open, right pane on desktop */}
          <div
            className={`flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card md:flex ${
              selected || detailLoading ? "flex" : "hidden"
            }`}
          >
            {(selected || detailLoading) && (
              <div className="flex shrink-0 items-center border-b border-border px-4 py-2.5 md:hidden">
                <button
                  type="button"
                  onClick={() => {
                    setSelected(null);
                    setSelectedId(null);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Back to {view === "inbox" ? "Inbox" : "Sent"}
                </button>
              </div>
            )}
            <div className="min-h-0 flex-1">
              {detailLoading ? (
                <div
                  role="status"
                  aria-label="Loading email"
                  className="flex h-full items-center justify-center"
                >
                  <Loader2 className="h-6 w-6 animate-spin text-emerald-300" />
                </div>
              ) : detailError ? (
                <MailErrorState
                  title="Unable to open email"
                  description={detailError}
                />
              ) : selected ? (
                <EmailViewer email={selected} onReply={handleReply} />
              ) : (
                <MailEmptyState
                  title="Select an email"
                  description="Choose a message from the list to read it here."
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {composeOpen && (
        <ComposeEmailModal
          key={`${composeTo}|${composeSubject}`}
          initialTo={composeTo}
          initialSubject={composeSubject}
          onClose={() => setComposeOpen(false)}
          onSent={() => {
            setSentNotice(true);
            if (view === "sent") {
              void loadList("sent");
            }
          }}
        />
      )}
    </AppShell>
  );
}
