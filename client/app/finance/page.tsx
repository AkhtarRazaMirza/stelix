"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  EXPENSE_CATEGORIES,
  createExpense,
  deleteBudget,
  deleteExpense,
  downloadAuthenticatedExport,
  formatCurrency,
  getFinanceOverview,
  upsertBudget,
} from "@/lib/api/productivity";
import type { FinanceOverview } from "@/types/productivity";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDownRight,
  ArrowUpRight,
  Download,
  Plus,
  Trash2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";

const PIE_COLORS = [
  "#34d399",
  "#60a5fa",
  "#fbbf24",
  "#a78bfa",
  "#fb7185",
  "#22d3ee",
  "#f97316",
  "#94a3b8",
];

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function FinancePage() {
  const [selectedMonth, setSelectedMonth] = useState<string>("");
  const [overview, setOverview] = useState<FinanceOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [txOpen, setTxOpen] = useState(false);
  const [txType, setTxType] = useState<"expense" | "income">("expense");
  const [txAmount, setTxAmount] = useState("");
  const [txCategory, setTxCategory] = useState<string>("Food & Dining");
  const [txDate, setTxDate] = useState<string>(getTodayDateString());
  const [txNote, setTxNote] = useState("");
  const [txSubmitting, setTxSubmitting] = useState(false);

  const [budgetOpen, setBudgetOpen] = useState(false);
  const [budgetCategory, setBudgetCategory] = useState<string>("Food & Dining");
  const [budgetLimit, setBudgetLimit] = useState("");
  const [budgetSubmitting, setBudgetSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: "expense" | "budget";
    id: string;
    label: string;
  } | null>(null);
  const [deletingTarget, setDeletingTarget] = useState(false);

  const loadFinance = useCallback(async (month?: string) => {
    try {
      setError(null);
      const res = await getFinanceOverview(month || undefined);
      setOverview(res);
      if (!month) {
        setSelectedMonth(res.activeMonth);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load finance");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadFinance(selectedMonth || undefined);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadFinance, selectedMonth]);

  const spendingMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of overview?.spendingByCategory ?? []) {
      map.set(row.category, row.amount);
    }
    return map;
  }, [overview]);

  async function handleAddTransaction(e: React.FormEvent) {
    e.preventDefault();
    const numeric = Number(txAmount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      toast.error("Amount must be greater than zero");
      return;
    }

    setTxSubmitting(true);
    try {
      await createExpense({
        type: txType,
        amount: numeric,
        category: txCategory,
        date: txDate,
        note: txNote.trim(),
      });
      toast.success(
        `${txType === "income" ? "Income" : "Expense"} recorded`
      );
      setTxOpen(false);
      setTxAmount("");
      setTxNote("");
      await loadFinance(selectedMonth || undefined);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save transaction"
      );
    } finally {
      setTxSubmitting(false);
    }
  }

  async function handleSaveBudget(e: React.FormEvent) {
    e.preventDefault();
    const numeric = Number(budgetLimit);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      toast.error("Monthly limit must be positive");
      return;
    }
    setBudgetSubmitting(true);
    try {
      await upsertBudget(budgetCategory, numeric);
      toast.success(`Budget updated for ${budgetCategory}`);
      setBudgetOpen(false);
      setBudgetLimit("");
      await loadFinance(selectedMonth || undefined);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save budget");
    } finally {
      setBudgetSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeletingTarget(true);
    try {
      if (deleteTarget.kind === "expense") {
        await deleteExpense(deleteTarget.id);
        toast.success("Entry deleted");
      } else {
        await deleteBudget(deleteTarget.id);
        toast.success("Budget removed");
      }
      setDeleteTarget(null);
      await loadFinance(selectedMonth || undefined);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeletingTarget(false);
    }
  }

  async function handleExportCsv() {
    try {
      await downloadAuthenticatedExport("expenses", "stelix-expenses.csv");
      toast.success("Expenses CSV exported");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed");
    }
  }

  if (loading) {
    return (
      <AppShell>
        <div className="mx-auto max-w-7xl">
          <LoadingState variant="dashboard" label="Loading Finance & Budgets..." />
        </div>
      </AppShell>
    );
  }

  if (error || !overview) {
    return (
      <AppShell>
        <div className="mx-auto max-w-7xl">
          <ErrorState
            title="Could not load finances"
            description={error || "Unexpected error"}
            onRetry={() => loadFinance(selectedMonth || undefined)}
          />
        </div>
      </AppShell>
    );
  }

  const currency = overview.currency;
  const allMonths = overview.allMonths ?? [];
  const monthOptions = allMonths.includes(overview.activeMonth)
    ? allMonths
    : [overview.activeMonth, ...allMonths];

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6">
        <PageHeader
          title="Finance & Budgets"
          description="Manual income/expense ledger, monthly category budgets, cashflow charts, and CSV export."
          actions={
            <>
              <Select
                value={overview.activeMonth}
                onValueChange={setSelectedMonth}
              >
                <SelectTrigger aria-label="Select month" className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {monthOptions.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button variant="outline" onClick={handleExportCsv}>
                <Download className="h-4 w-4" aria-hidden="true" />
                Export CSV
              </Button>

              <Button variant="outline" onClick={() => setBudgetOpen(true)}>
                <Wallet className="h-4 w-4" aria-hidden="true" />
                Set Budget
              </Button>

              <Button onClick={() => setTxOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Log Entry
              </Button>
            </>
          }
        />

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            title={`Income (${overview.activeMonth})`}
            value={formatCurrency(overview.monthlyIncome, currency)}
            icon={ArrowUpRight}
            tone="emerald"
          />
          <StatCard
            title={`Expenses (${overview.activeMonth})`}
            value={formatCurrency(overview.monthlyExpense, currency)}
            icon={ArrowDownRight}
            tone="rose"
          />
          <StatCard
            title="Net Cashflow"
            value={formatCurrency(overview.netCashflow, currency)}
            icon={Wallet}
            tone={overview.netCashflow >= 0 ? "default" : "rose"}
          />
        </div>

        {/* Charts */}
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="min-w-0 lg:col-span-5">
            <h2 className="mb-4 text-base font-semibold text-foreground">
              Spending by Category
            </h2>
            {overview.spendingByCategory.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">
                No expenses logged for {overview.activeMonth}.
              </p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={overview.spendingByCategory}
                      dataKey="amount"
                      nameKey="category"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={86}
                      paddingAngle={3}
                    >
                      {overview.spendingByCategory.map((entry, idx) => (
                        <Cell
                          key={entry.category}
                          fill={PIE_COLORS[idx % PIE_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#131b17",
                        borderColor: "rgba(182, 212, 194, 0.18)",
                        borderRadius: "10px",
                        color: "#edf3ef",
                      }}
                      formatter={(val) =>
                        formatCurrency(Number(val ?? 0), currency)
                      }
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card className="min-w-0 lg:col-span-7">
            <h2 className="mb-4 text-base font-semibold text-foreground">
              Monthly Cashflow
            </h2>
            {overview.cashflowByMonth.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">
                Log income or expenses to compare monthly cashflow trends.
              </p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={overview.cashflowByMonth}
                    margin={{ top: 8, right: 8, left: -12, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(182, 212, 194, 0.12)" />
                    <XAxis dataKey="month" stroke="#9eb0a5" fontSize={12} />
                    <YAxis stroke="#9eb0a5" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#131b17",
                        borderColor: "rgba(182, 212, 194, 0.18)",
                        borderRadius: "10px",
                        color: "#edf3ef",
                      }}
                      formatter={(val) =>
                        formatCurrency(Number(val ?? 0), currency)
                      }
                    />
                    <Bar
                      dataKey="income"
                      fill="#34d399"
                      radius={[4, 4, 0, 0]}
                      name="Income"
                    />
                    <Bar
                      dataKey="expense"
                      fill="#fb7185"
                      radius={[4, 4, 0, 0]}
                      name="Expense"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </div>

        {/* Budgets + Ledger */}
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="min-w-0 lg:col-span-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">
                Monthly Budgets
              </h2>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setBudgetOpen(true)}
              >
                Add / Update
              </Button>
            </div>

            {overview.budgets.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No category budgets configured yet. Set monthly limits to track
                overspending.
              </p>
            ) : (
              <div className="space-y-3">
                {overview.budgets.map((budget) => {
                  const limit = Number(budget.monthlyLimit);
                  const spent = spendingMap.get(budget.category) ?? 0;
                  const pct =
                    limit > 0 ? Math.round((spent / limit) * 100) : 0;
                  const exceeded = spent > limit;
                  return (
                    <div
                      key={budget.id}
                      className="rounded-xl border border-border/80 bg-surface-recessed p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {budget.category}
                          </p>
                          <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                            {formatCurrency(spent, currency)} of{" "}
                            {formatCurrency(limit, currency)} ({pct}%)
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {exceeded && (
                            <Badge variant="destructive">Over Budget</Badge>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                kind: "budget",
                                id: budget.id,
                                label: `${budget.category} monthly budget`,
                              })
                            }
                            aria-label={`Delete budget ${budget.category}`}
                            className="rounded-md p-1.5 text-muted-foreground transition hover:bg-red-500/15 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <Progress
                        aria-label={`${budget.category} monthly budget usage`}
                        value={Math.min(100, pct)}
                        className="mt-2.5 h-2"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="min-w-0 overflow-hidden p-0 sm:p-0 lg:col-span-7">
            <div className="border-b border-border px-5 py-4">
              <h2 className="text-base font-semibold text-foreground">
                Transactions ({overview.activeMonth})
              </h2>
            </div>

            {overview.expenses.length === 0 ? (
              <div className="p-6 text-sm text-muted-foreground">
                No entries recorded for this month.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Date</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Note</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overview.expenses.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="tabular-nums text-muted-foreground">
                        {entry.date}
                      </TableCell>
                      <TableCell className="font-medium text-foreground">
                        {entry.category}
                      </TableCell>
                      <TableCell className="max-w-[200px] truncate text-muted-foreground">
                        {entry.note || "—"}
                      </TableCell>
                      <TableCell
                        className={`text-right font-medium tabular-nums ${
                          entry.type === "income"
                            ? "text-emerald-400"
                            : "text-rose-400"
                        }`}
                      >
                        {entry.type === "income" ? "+" : "-"}
                        {formatCurrency(entry.amount, currency)}
                      </TableCell>
                      <TableCell className="text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              kind: "expense",
                              id: entry.id,
                              label: `${entry.category} (${formatCurrency(entry.amount, currency)})`,
                            })
                          }
                          aria-label={`Delete ${entry.category} entry`}
                          className="rounded-md p-1.5 text-muted-foreground transition hover:bg-red-500/15 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </div>
      </div>

      {/* Add Transaction Modal */}
      <Dialog open={txOpen} onOpenChange={setTxOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log Financial Entry</DialogTitle>
            <DialogDescription>
              Manual income or expense tracking in {currency}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddTransaction} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tx-type">Type</Label>
                <Select
                  value={txType}
                  onValueChange={(v) => setTxType(v as "expense" | "income")}
                >
                  <SelectTrigger
                    id="tx-type"
                    aria-label="Entry type"
                    className="w-full"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="expense">Expense</SelectItem>
                    <SelectItem value="income">Income</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tx-amount">Amount ({currency})</Label>
                <Input
                  id="tx-amount"
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  placeholder="450"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tx-category">Category</Label>
                <Select value={txCategory} onValueChange={setTxCategory}>
                  <SelectTrigger
                    id="tx-category"
                    aria-label="Entry category"
                    className="w-full"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPENSE_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tx-date">Date</Label>
                <Input
                  id="tx-date"
                  required
                  type="date"
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tx-note">Note</Label>
              <Input
                id="tx-note"
                value={txNote}
                onChange={(e) => setTxNote(e.target.value)}
                placeholder="Lunch, AWS bill, consulting invoice..."
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setTxOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={txSubmitting}>
                {txSubmitting ? "Saving..." : "Save Entry"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Budget Modal */}
      <Dialog open={budgetOpen} onOpenChange={setBudgetOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Configure Monthly Budget</DialogTitle>
            <DialogDescription>
              Set a monthly spending threshold per category.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveBudget} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="budget-category">Category</Label>
              <Select value={budgetCategory} onValueChange={setBudgetCategory}>
                <SelectTrigger
                  id="budget-category"
                  aria-label="Budget category"
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="budget-limit">Monthly Limit ({currency})</Label>
              <Input
                id="budget-limit"
                required
                type="number"
                step="0.01"
                min="1"
                value={budgetLimit}
                onChange={(e) => setBudgetLimit(e.target.value)}
                placeholder="8000"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setBudgetOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={budgetSubmitting}>
                {budgetSubmitting ? "Saving..." : "Save Budget"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={
          deleteTarget?.kind === "budget"
            ? "Delete monthly budget"
            : "Delete ledger entry"
        }
        description={
          deleteTarget
            ? `Remove "${deleteTarget.label}"? Your totals and charts will recalculate immediately.`
            : ""
        }
        confirmLabel={
          deleteTarget?.kind === "budget" ? "Delete Budget" : "Delete Entry"
        }
        loading={deletingTarget}
        onConfirm={handleConfirmDelete}
      />
    </AppShell>
  );
}
