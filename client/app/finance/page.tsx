"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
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
import { Download, Plus, Trash2, Wallet } from "lucide-react";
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

  async function handleDeleteExpense(id: string) {
    try {
      await deleteExpense(id);
      toast.success("Entry deleted");
      await loadFinance(selectedMonth || undefined);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  }

  async function handleDeleteBudget(id: string) {
    try {
      await deleteBudget(id);
      toast.success("Budget removed");
      await loadFinance(selectedMonth || undefined);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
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
        <LoadingState />
      </AppShell>
    );
  }

  if (error || !overview) {
    return (
      <AppShell>
        <ErrorState
          title="Could not load finances"
          description={error || "Unexpected error"}
          onRetry={() => loadFinance(selectedMonth || undefined)}
        />
      </AppShell>
    );
  }

  const currency = overview.currency;
  const monthOptions = overview.allMonths.includes(overview.activeMonth)
    ? overview.allMonths
    : [overview.activeMonth, ...overview.allMonths];

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <PageHeader
            title="Finance & Budgets"
            description="Manual income/expense ledger, monthly category budgets, cashflow charts, and CSV export."
          />

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Select
              value={overview.activeMonth}
              onValueChange={setSelectedMonth}
            >
              <SelectTrigger
                aria-label="Select month"
                className="w-36 border-white/10 bg-[#111111] text-white"
              >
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
              <Download className="mr-1.5 h-4 w-4" />
              Export CSV
            </Button>

            <Button variant="outline" onClick={() => setBudgetOpen(true)}>
              <Wallet className="mr-1.5 h-4 w-4" />
              Set Budget
            </Button>

            <Button onClick={() => setTxOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Log Entry
            </Button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card className="p-5">
            <p className="text-xs text-zinc-400">
              Income ({overview.activeMonth})
            </p>
            <p className="mt-1 text-2xl font-semibold text-emerald-400">
              {formatCurrency(overview.monthlyIncome, currency)}
            </p>
          </Card>

          <Card className="p-5">
            <p className="text-xs text-zinc-400">
              Expenses ({overview.activeMonth})
            </p>
            <p className="mt-1 text-2xl font-semibold text-rose-400">
              {formatCurrency(overview.monthlyExpense, currency)}
            </p>
          </Card>

          <Card className="p-5">
            <p className="text-xs text-zinc-400">Net Cashflow</p>
            <p
              className={`mt-1 text-2xl font-semibold ${
                overview.netCashflow >= 0 ? "text-white" : "text-rose-400"
              }`}
            >
              {formatCurrency(overview.netCashflow, currency)}
            </p>
          </Card>
        </div>

        {/* Charts */}
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <h2 className="mb-4 text-lg font-semibold text-white">
              Spending by Category
            </h2>
            {overview.spendingByCategory.length === 0 ? (
              <p className="py-12 text-center text-sm text-zinc-400">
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
                        backgroundColor: "#111111",
                        borderColor: "rgba(255,255,255,0.1)",
                        color: "#ffffff",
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

          <Card className="lg:col-span-7">
            <h2 className="mb-4 text-lg font-semibold text-white">
              Monthly Cashflow
            </h2>
            {overview.cashflowByMonth.length === 0 ? (
              <p className="py-12 text-center text-sm text-zinc-400">
                Log income or expenses to compare monthly cashflow trends.
              </p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overview.cashflowByMonth}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                    <XAxis dataKey="month" stroke="#a1a1aa" fontSize={12} />
                    <YAxis stroke="#a1a1aa" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#111111",
                        borderColor: "rgba(255,255,255,0.1)",
                        color: "#ffffff",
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
          <Card className="lg:col-span-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">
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
              <p className="text-sm text-zinc-400">
                No category budgets configured yet. Set monthly limits to track
                overspending.
              </p>
            ) : (
              <div className="space-y-4">
                {overview.budgets.map((budget) => {
                  const limit = Number(budget.monthlyLimit);
                  const spent = spendingMap.get(budget.category) ?? 0;
                  const pct =
                    limit > 0 ? Math.round((spent / limit) * 100) : 0;
                  const exceeded = spent > limit;
                  return (
                    <div
                      key={budget.id}
                      className="rounded-lg border border-white/10 bg-black/40 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-white">
                            {budget.category}
                          </p>
                          <p className="text-xs text-zinc-400">
                            {formatCurrency(spent, currency)} of{" "}
                            {formatCurrency(limit, currency)} ({pct}%)
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {exceeded && (
                            <Badge
                              variant="outline"
                              className="border-red-500/40 bg-red-500/15 text-red-300"
                            >
                              Over Budget
                            </Badge>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteBudget(budget.id)}
                            aria-label={`Delete budget ${budget.category}`}
                            className="rounded p-1 text-zinc-400 hover:bg-red-500/10 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <Progress
                        value={Math.min(100, pct)}
                        className="mt-2.5 h-2"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="lg:col-span-7 overflow-hidden p-0">
            <div className="border-b border-white/10 px-6 py-4">
              <h2 className="text-lg font-semibold text-white">
                Transactions ({overview.activeMonth})
              </h2>
            </div>

            {overview.expenses.length === 0 ? (
              <div className="p-6 text-sm text-zinc-400">
                No entries recorded for this month.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-white/10 hover:bg-transparent">
                    <TableHead>Date</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Note</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overview.expenses.map((entry) => (
                    <TableRow key={entry.id} className="border-white/10">
                      <TableCell className="text-zinc-300">
                        {entry.date}
                      </TableCell>
                      <TableCell className="text-white">
                        {entry.category}
                      </TableCell>
                      <TableCell className="max-w-[200px] truncate text-zinc-400">
                        {entry.note || "—"}
                      </TableCell>
                      <TableCell
                        className={`text-right font-medium ${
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
                          onClick={() => handleDeleteExpense(entry.id)}
                          aria-label={`Delete ${entry.category} entry`}
                          className="rounded p-1 text-zinc-400 hover:bg-red-500/10 hover:text-red-400"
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
        <DialogContent className="border-white/10 bg-[#111111] text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log Financial Entry</DialogTitle>
            <DialogDescription className="text-zinc-400">
              Manual income or expense tracking in {currency}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddTransaction} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="tx-type">Type</Label>
                <Select
                  value={txType}
                  onValueChange={(v) => setTxType(v as "expense" | "income")}
                >
                  <SelectTrigger
                    id="tx-type"
                    aria-label="Entry type"
                    className="w-full border-border bg-background/80 text-foreground"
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
                  className="border-white/10 bg-black text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="tx-category">Category</Label>
                <Select value={txCategory} onValueChange={setTxCategory}>
                  <SelectTrigger
                    id="tx-category"
                    aria-label="Entry category"
                    className="w-full border-border bg-background/80 text-foreground"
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
                  className="border-white/10 bg-black text-white"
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
                className="border-white/10 bg-black text-white"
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
        <DialogContent className="border-white/10 bg-[#111111] text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Configure Monthly Budget</DialogTitle>
            <DialogDescription className="text-zinc-400">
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
                  className="w-full border-border bg-background/80 text-foreground"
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
                className="border-white/10 bg-black text-white"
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
    </AppShell>
  );
}
