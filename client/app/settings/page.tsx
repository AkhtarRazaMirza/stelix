"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { IntegrationCard } from "@/components/settings/integration-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { StatusBanner } from "@/components/ui/status-banner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { getCurrentUser, logout } from "@/lib/api/auth";
import {
  getIntegrations,
  connectIntegration,
  disconnectIntegration,
} from "@/lib/api/integrations";
import {
  deleteAccount,
  downloadAuthenticatedExport,
  getPreferences,
  updatePreferences,
} from "@/lib/api/productivity";
import type { UserPreferences } from "@/types/productivity";
import { Download, LogOut, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";

type User = {
  id: string;
  full_name: string;
  email: string;
  created_at: string;
};

type Integration = {
  id: string | null;
  provider: string;
  connected: boolean;
  reconnectRequired?: boolean;
};

const PROVIDER_LABELS: Record<string, string> = {
  gmail: "Gmail",
  googlecalendar: "Google Calendar",
};

function providerLabel(provider: string) {
  return PROVIDER_LABELS[provider] ?? provider;
}

export default function SettingsPage() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [prefs, setPrefs] = useState<UserPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [banner, setBanner] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const loadIntegrations = useCallback(async () => {
    const integrationData = await getIntegrations();
    setIntegrations(integrationData.integrations);
  }, []);

  const loadAll = useCallback(async (withSpinner = false) => {
    try {
      setLoadError(null);
      if (withSpinner) setLoading(true);
      const [userData, prefRes] = await Promise.all([
        getCurrentUser(),
        getPreferences(),
        loadIntegrations(),
      ]);

      setUser(userData.user);
      setPrefs(prefRes.preferences);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Failed to load settings."
      );
    } finally {
      setLoading(false);
    }
  }, [loadIntegrations]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadAll(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadAll]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connected = params.get("connected");
    const error = params.get("error");

    if (connected || error) {
      const message = connected
        ? `${providerLabel(connected)} connected successfully.`
        : "Failed to connect. Please try again.";
      const type = connected ? ("success" as const) : ("error" as const);
      queueMicrotask(() => {
        setBanner({ type, message });
      });
      router.replace("/settings");
    }
  }, [router]);

  async function handleLogout() {
    try {
      await logout();
      router.push("/login");
    } catch {
      toast.error("Logout failed");
    }
  }

  const handleConnect = useCallback(async (_id: string, provider: string) => {
    setActionLoading(provider);
    try {
      const { url } = await connectIntegration(provider);
      window.location.href = url;
    } catch {
      setBanner({
        type: "error",
        message: "Failed to start the connection. Please try again.",
      });
      setActionLoading(null);
    }
  }, []);

  const handleDisconnect = useCallback(
    async (id: string, provider: string) => {
      setActionLoading(provider);
      try {
        await disconnectIntegration(id);
        await loadIntegrations();
        toast.success(`${providerLabel(provider)} disconnected`);
      } catch {
        toast.error("Failed to disconnect integration");
      } finally {
        setActionLoading(null);
      }
    },
    [loadIntegrations]
  );

  async function handleSavePreferences(e: React.FormEvent) {
    e.preventDefault();
    if (!prefs) return;
    if (!prefs.weatherCity.trim() || !prefs.timezone.trim()) {
      toast.error("Weather city and timezone are required");
      return;
    }

    setSavingPrefs(true);
    try {
      const res = await updatePreferences({
        currency: prefs.currency,
        timezone: prefs.timezone.trim(),
        weatherCity: prefs.weatherCity.trim(),
        tempUnit: prefs.tempUnit,
        pomodoroWorkMin: prefs.pomodoroWorkMin,
        pomodoroBreakMin: prefs.pomodoroBreakMin,
        pomodoroLongBreakMin: prefs.pomodoroLongBreakMin,
      });
      setPrefs(res.preferences);
      toast.success("Preferences updated");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save preferences"
      );
    } finally {
      setSavingPrefs(false);
    }
  }

  async function handleExport(
    kind: "bookmarks" | "expenses" | "account",
    filename: string
  ) {
    try {
      await downloadAuthenticatedExport(kind, filename);
      toast.success(`Downloaded ${filename}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed");
    }
  }

  async function handlePermanentDelete() {
    if (deleteConfirmText !== "DELETE") return;
    setDeletingAccount(true);
    try {
      await deleteAccount();
      toast.success("Account permanently deleted");
      router.push("/login");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to delete account"
      );
      setDeletingAccount(false);
    }
  }

  if (loading) {
    return (
      <AppShell>
        <div className="mx-auto max-w-5xl space-y-6">
          <PageHeader
            title="Settings"
            description="Manage your profile, workspace preferences, Google integrations, and data portability."
          />
          <LoadingState variant="form" label="Loading settings..." />
        </div>
      </AppShell>
    );
  }

  if (loadError) {
    return (
      <AppShell>
        <div className="mx-auto max-w-5xl space-y-6">
          <PageHeader
            title="Settings"
            description="Manage your profile, workspace preferences, Google integrations, and data portability."
          />
          <ErrorState
            title="Unable to load settings"
            description={loadError}
            onRetry={() => void loadAll(true)}
          />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-6">
        <PageHeader
          title="Settings"
          description="Manage your profile, workspace preferences, Google integrations, and data portability."
        />

        {banner && (
          <StatusBanner tone={banner.type}>{banner.message}</StatusBanner>
        )}

        {/* Profile */}
        <Card>
          <h3 className="mb-5 text-base font-semibold text-foreground">
            Profile Information
          </h3>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">
                Full Name
              </p>
              <p className="mt-1 truncate text-sm font-medium text-foreground">
                {user?.full_name}
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">
                Email Address
              </p>
              <p className="mt-1 break-all text-sm font-medium text-foreground">
                {user?.email}
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">
                Account Created
              </p>
              <p className="mt-1 text-sm font-medium text-foreground">
                {user?.created_at
                  ? new Date(user.created_at).toLocaleDateString()
                  : "—"}
              </p>
            </div>
          </div>
        </Card>

        {/* Workspace Preferences */}
        {prefs && (
          <Card>
            <h3 className="mb-5 text-base font-semibold text-foreground">
              Workspace Preferences
            </h3>

            <form onSubmit={handleSavePreferences} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="pref-currency">Currency</Label>
                  <Select
                    value={prefs.currency}
                    onValueChange={(val) =>
                      setPrefs((p) =>
                        p
                          ? {
                              ...p,
                              currency: val as UserPreferences["currency"],
                            }
                          : p
                      )
                    }
                  >
                    <SelectTrigger
                      id="pref-currency"
                      aria-label="Currency"
                      className="w-full"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="INR">INR (₹)</SelectItem>
                      <SelectItem value="USD">USD ($)</SelectItem>
                      <SelectItem value="EUR">EUR (€)</SelectItem>
                      <SelectItem value="GBP">GBP (£)</SelectItem>
                      <SelectItem value="JPY">JPY (¥)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="pref-temp-unit">Temperature Unit</Label>
                  <Select
                    value={prefs.tempUnit}
                    onValueChange={(val) =>
                      setPrefs((p) =>
                        p ? { ...p, tempUnit: val as "metric" | "imperial" } : p
                      )
                    }
                  >
                    <SelectTrigger
                      id="pref-temp-unit"
                      aria-label="Temperature Unit"
                      className="w-full"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="metric">°C (Metric)</SelectItem>
                      <SelectItem value="imperial">°F (Imperial)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pref-city">Default Weather City</Label>
                  <Input
                    id="pref-city"
                    value={prefs.weatherCity}
                    onChange={(e) =>
                      setPrefs((p) =>
                        p ? { ...p, weatherCity: e.target.value } : p
                      )
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pref-tz">Timezone</Label>
                  <Input
                    id="pref-tz"
                    value={prefs.timezone}
                    onChange={(e) =>
                      setPrefs((p) =>
                        p ? { ...p, timezone: e.target.value } : p
                      )
                    }
                  />
                </div>
              </div>

              <Button type="submit" disabled={savingPrefs}>
                {savingPrefs ? "Saving..." : "Save Preferences"}
              </Button>
            </form>
          </Card>
        )}

        {/* Integrations */}
        <Card>
          <h3 className="mb-5 text-base font-semibold text-foreground">
            Connected Services
          </h3>

          <div className="grid gap-4 md:grid-cols-2">
            {integrations.map((integration) => (
              <IntegrationCard
                key={integration.provider}
                id={integration.id || integration.provider}
                title={providerLabel(integration.provider)}
                description={
                  integration.provider === "gmail"
                    ? "Read, search, and manage your emails"
                    : "Manage your meetings and schedule"
                }
                connected={integration.connected}
                reconnectRequired={Boolean(integration.reconnectRequired)}
                loading={actionLoading === integration.provider}
                onConnect={() =>
                  handleConnect(integration.id || "", integration.provider)
                }
                onDisconnect={() => {
                  if (integration.id) {
                    void handleDisconnect(integration.id, integration.provider);
                  }
                }}
              />
            ))}
          </div>
        </Card>

        {/* Data Export */}
        <Card>
          <h3 className="mb-1.5 text-base font-semibold text-foreground">
            Data Export &amp; Portability
          </h3>
          <p className="mb-4 text-sm text-muted-foreground">
            Download your complete Stelix workspace archive in JSON or export
            individual ledgers in CSV format.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Button
              variant="outline"
              onClick={() =>
                handleExport("account", "stelix-workspace-export.json")
              }
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export Full JSON Archive
            </Button>
            <Button
              variant="outline"
              onClick={() => handleExport("bookmarks", "stelix-bookmarks.csv")}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Bookmarks CSV
            </Button>
            <Button
              variant="outline"
              onClick={() => handleExport("expenses", "stelix-expenses.csv")}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Expenses CSV
            </Button>
          </div>
        </Card>

        {/* Account & Security */}
        <Card className="border-red-500/20">
          <div className="mb-4 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-red-300" aria-hidden="true" />
            <h3 className="text-base font-semibold text-foreground">
              Account &amp; Session
            </h3>
          </div>
          <p className="mb-4 text-sm text-muted-foreground">
            Sign out of your active session or permanently erase your workspace data.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" onClick={handleLogout}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Logout
            </Button>

            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setDeleteConfirmText("");
                setDeleteModalOpen(true);
              }}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Delete Account Permanently
            </Button>
          </div>
        </Card>
      </div>

      <Dialog open={deleteModalOpen} onOpenChange={setDeleteModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-red-300">
              Delete Stelix Account
            </DialogTitle>
            <DialogDescription>
              This permanently removes your profile, tasks, focus sessions,
              bookmarks, expenses, budgets, habits, notes, and integrations. Type{" "}
              <strong className="text-foreground">DELETE</strong> to confirm.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5">
            <Label htmlFor="delete-confirm">Confirmation</Label>
            <Input
              id="delete-confirm"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="Type DELETE"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteConfirmText !== "DELETE" || deletingAccount}
              onClick={handlePermanentDelete}
            >
              {deletingAccount ? "Deleting..." : "Confirm Deletion"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
