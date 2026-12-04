"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { IntegrationCard } from "@/components/settings/integration-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Download, Trash2 } from "lucide-react";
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

  useEffect(() => {
    async function load() {
      try {
        const [userData, prefRes] = await Promise.all([
          getCurrentUser(),
          getPreferences(),
          loadIntegrations(),
        ]);

        setUser(userData.user);
        setPrefs(prefRes.preferences);
      } catch (error) {
        console.error(error);
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, [loadIntegrations]);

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
    } catch (error) {
      console.error(error);
    }
  }

  const handleConnect = useCallback(async (_id: string, provider: string) => {
    setActionLoading(provider);
    try {
      const { url } = await connectIntegration(provider);
      window.location.href = url;
    } catch (error) {
      console.error("Failed to connect:", error);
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
      } catch (error) {
        console.error("Failed to disconnect:", error);
      } finally {
        setActionLoading(null);
      }
    },
    [loadIntegrations]
  );

  async function handleSavePreferences(e: React.FormEvent) {
    e.preventDefault();
    if (!prefs) return;
    setSavingPrefs(true);
    try {
      const res = await updatePreferences({
        currency: prefs.currency,
        timezone: prefs.timezone,
        weatherCity: prefs.weatherCity,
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
        <div className="p-6">Loading settings...</div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-8">
        <PageHeader
          title="Settings"
          description="Manage your profile, workspace preferences, Google integrations, and data portability."
        />

        {banner && (
          <div
            className={`rounded-lg border px-4 py-3 text-sm ${
              banner.type === "success"
                ? "border-green-500/20 bg-green-500/10 text-green-400"
                : "border-red-500/20 bg-red-500/10 text-red-400"
            }`}
          >
            {banner.message}
          </div>
        )}

        {/* Profile */}
        <div className="rounded-xl border border-white/10 bg-[#111111] p-6">
          <h3 className="mb-6 text-lg font-semibold">Profile Information</h3>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">Full Name</p>
              <p className="mt-1 truncate">{user?.full_name}</p>
            </div>

            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">Email Address</p>
              <p className="mt-1 break-all">{user?.email}</p>
            </div>

            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">Account Created</p>
              <p className="mt-1">
                {user?.created_at
                  ? new Date(user.created_at).toLocaleDateString()
                  : "-"}
              </p>
            </div>
          </div>
        </div>

        {/* Workspace Preferences */}
        {prefs && (
          <div className="rounded-xl border border-border bg-card p-6">
            <h3 className="mb-6 text-lg font-semibold">
              Workspace Preferences
            </h3>

            <form onSubmit={handleSavePreferences} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5 min-w-0">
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
                      className="w-full border-border bg-background/80 text-foreground"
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

                <div className="space-y-1.5 min-w-0">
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
                      className="w-full border-border bg-background/80 text-foreground"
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
                    className="border-white/10 bg-black text-white"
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
                    className="border-white/10 bg-black text-white"
                  />
                </div>
              </div>

              <Button type="submit" disabled={savingPrefs}>
                {savingPrefs ? "Saving..." : "Save Preferences"}
              </Button>
            </form>
          </div>
        )}

        {/* Integrations */}
        <div className="rounded-xl border border-border bg-card p-6">
          <h3 className="mb-6 text-lg font-semibold">Connected Services</h3>

          <div className="space-y-4">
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
        </div>

        {/* Data Export */}
        <div className="rounded-xl border border-border bg-card p-6">
          <h3 className="mb-2 text-lg font-semibold">
            Data Export & Portability
          </h3>
          <p className="mb-4 text-sm text-zinc-400">
            Download your complete Stelix workspace archive in JSON or export
            individual ledgers in CSV format.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button
              variant="outline"
              onClick={() =>
                handleExport("account", "stelix-workspace-export.json")
              }
            >
              <Download className="mr-1.5 h-4 w-4" />
              Export Full JSON Archive
            </Button>
            <Button
              variant="outline"
              onClick={() => handleExport("bookmarks", "stelix-bookmarks.csv")}
            >
              <Download className="mr-1.5 h-4 w-4" />
              Bookmarks CSV
            </Button>
            <Button
              variant="outline"
              onClick={() => handleExport("expenses", "stelix-expenses.csv")}
            >
              <Download className="mr-1.5 h-4 w-4" />
              Expenses CSV
            </Button>
          </div>
        </div>

        {/* Account */}
        <div className="rounded-xl border border-border bg-card p-6">
          <h3 className="mb-6 text-lg font-semibold">Account</h3>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={handleLogout}
              className="rounded-lg border border-white/15 px-4 py-2 text-sm transition hover:bg-white/5"
            >
              Logout
            </button>

            <Button
              variant="destructive"
              onClick={() => {
                setDeleteConfirmText("");
                setDeleteModalOpen(true);
              }}
            >
              <Trash2 className="mr-1.5 h-4 w-4" />
              Delete Account Permanently
            </Button>
          </div>
        </div>
      </div>

      <Dialog open={deleteModalOpen} onOpenChange={setDeleteModalOpen}>
        <DialogContent className="border-white/10 bg-[#111111] text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-red-400">
              Delete Stelix Account
            </DialogTitle>
            <DialogDescription className="text-zinc-400">
              This permanently removes your profile, tasks, focus sessions,
              bookmarks, expenses, budgets, habits, notes, and integrations. Type{" "}
              <strong className="text-white">DELETE</strong> to confirm.
            </DialogDescription>
          </DialogHeader>

          <Input
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder="Type DELETE"
            className="border-white/10 bg-black text-white"
          />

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
