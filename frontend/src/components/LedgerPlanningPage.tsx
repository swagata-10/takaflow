import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  CircleAlert,
  Download,
  Goal,
  Landmark,
  Plus,
  ShieldCheck,
  Target,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import {
  formatMinorUnits,
  getCurrencyMetadata,
  listSupportedCurrencies,
  parseAmountToMinorUnits,
  type CurrencyCode,
} from "../lib/currency";
import { EXPENSE_CATEGORIES, type WorkspaceData } from "../data/model";
import type { ExchangeRateQuote, LedgerAccount } from "../data/ledger";
import type { LedgerWorkspaceData } from "../data/ledgerWorkspace";
import {
  createEmptyLedgerWorkspace,
  importLegacyWorkspaceIntoLedger,
  parseRateToRational,
  validateLedgerWorkspace,
} from "../data/ledgerWorkspace";
import {
  archiveLedgerGoal,
  createLedgerGoal,
  deleteLedgerBudget,
  ledgerGoalBalance,
  linkLegacyGoalToLedger,
  postGoalMovement,
  saveLedgerBudget,
  updateLedgerGoal,
} from "../data/ledgerPlanning";
import { projectLedgerTransactions } from "../data/ledgerTransactions";
import { loadLedgerWorkspace, saveLedgerWorkspace } from "../lib/storage";
import type { WorkspaceBudgetV2, WorkspaceGoalV2 } from "../data/migrations";

type Mode = "budgets" | "goals";
type Props = {
  mode: Mode;
  legacyWorkspace: WorkspaceData;
  onOpenAccounts: () => void;
  onNotice: (message: string) => void;
  onLedgerChange: (workspace: LedgerWorkspaceData) => void;
};

function todayISO(): string {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
}

function currentMonth(): string {
  return todayISO().slice(0, 7);
}

function newId(prefix: string): string {
  const id = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  return prefix + "-" + id;
}

function minorToInput(amountMinor: number, currencyCode: CurrencyCode): string {
  const precision = getCurrencyMetadata(currencyCode).minorUnits;
  const factor = 10n ** BigInt(precision);
  const value = BigInt(Math.abs(amountMinor));
  return (amountMinor < 0 ? "-" : "") +
    (value / factor).toString() +
    (precision ? "." + (value % factor).toString().padStart(precision, "0") : "");
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="ledger-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export default function LedgerPlanningPage({
  mode,
  legacyWorkspace,
  onOpenAccounts,
  onNotice,
  onLedgerChange,
}: Props) {
  const [workspace, setWorkspace] = useState<LedgerWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [month, setMonth] = useState(currentMonth());
  const [budgetDialog, setBudgetDialog] = useState<WorkspaceBudgetV2 | "new" | null>(null);
  const [goalDialog, setGoalDialog] = useState<WorkspaceGoalV2 | "new" | null>(null);
  const [movementGoal, setMovementGoal] = useState<WorkspaceGoalV2 | null>(null);
  const [movementDirection, setMovementDirection] = useState<"deposit" | "withdraw">("deposit");
  const [otherAccountId, setOtherAccountId] = useState("");
  const [otherAmount, setOtherAmount] = useState("");
  const [goalAmount, setGoalAmount] = useState("");
  const [movementDate, setMovementDate] = useState(todayISO());
  const [otherRateInput, setOtherRateInput] = useState("");
  const [goalRateInput, setGoalRateInput] = useState("");
  const [movementError, setMovementError] = useState("");
  const [budgetCategory, setBudgetCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [budgetLimit, setBudgetLimit] = useState("");
  const [budgetMonth, setBudgetMonth] = useState(currentMonth());
  const [budgetId, setBudgetId] = useState("");
  const [goalTitle, setGoalTitle] = useState("");
  const [goalTarget, setGoalTarget] = useState("");
  const [goalCurrency, setGoalCurrency] = useState<CurrencyCode>("BDT");
  const [goalDate, setGoalDate] = useState("");
  const [goalId, setGoalId] = useState("");

  useEffect(() => {
    let mounted = true;
    loadLedgerWorkspace()
      .then((value) => {
        if (!mounted) return;
        const loaded = value === null ? createEmptyLedgerWorkspace("BDT") : validateLedgerWorkspace(value);
        if (!loaded) throw new Error("The saved ledger is invalid. It has not been overwritten.");
        setWorkspace(loaded);
        if (value !== null) onLedgerChange(loaded);
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not load the planning ledger."))
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [onLedgerChange]);

  async function persist(next: LedgerWorkspaceData, message: string): Promise<boolean> {
    const validated = validateLedgerWorkspace(next);
    if (!validated) {
      setError("The planning change failed ledger validation and was not saved.");
      return false;
    }
    setBusy(true);
    setError("");
    try {
      await saveLedgerWorkspace(validated);
      setWorkspace(validated);
      onLedgerChange(validated);
      onNotice(message);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save your planning changes.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const transactions = useMemo(
    () => workspace ? projectLedgerTransactions(workspace) : [],
    [workspace],
  );

  const userAssetAccounts = useMemo(
    () => (workspace?.accounts ?? []).filter((account) =>
      account.accountType === "asset" &&
      account.active &&
      !account.id.startsWith("system-") &&
      !account.id.startsWith("legacy-") &&
      !account.id.startsWith("goal-reserve-"),
    ),
    [workspace],
  );

  const budgetRows = useMemo(() => {
    if (!workspace) return [];
    return workspace.budgets
      .filter((budget) => budget.month === month)
      .map((budget) => {
        const spent = transactions
          .filter((item) => item.direction === "expense" && item.category === budget.category && item.date.slice(0, 7) === budget.month)
          .reduce((sum, item) => sum + item.functionalAmountMinor, 0);
        return { ...budget, spent, remaining: budget.limitMinor - spent };
      })
      .sort((a, b) => b.spent / b.limitMinor - a.spent / a.limitMinor);
  }, [workspace, transactions, month]);

  const goalRows = useMemo(() => {
    if (!workspace) return [];
    return workspace.goals.map((goal) => ({
      ...goal,
      balanceMinor: ledgerGoalBalance(workspace, goal),
      reserveAccount: goal.accountId ? workspace.accounts.find((account) => account.id === goal.accountId) : undefined,
    })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [workspace]);

  async function importLegacy() {
    if (!workspace) return;
    if (workspace.ledgerCurrencyCode !== "BDT") {
      setError("The original workspace is BDT-only. It can only be imported into a BDT functional ledger.");
      return;
    }
    if (workspace.migration) {
      setError("The original BDT workspace has already been imported.");
      return;
    }
    if (!window.confirm("Copy your existing BDT transactions, budgets and savings goals into this financial ledger? The original BDT workspace remains untouched. Imported goal balances remain marked as historical, not verified account balances.")) return;
    try {
      await persist(importLegacyWorkspaceIntoLedger(workspace, legacyWorkspace), "Your existing planning records were copied into the ledger.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The legacy workspace could not be imported.");
    }
  }

  function openBudget(initial?: WorkspaceBudgetV2) {
    setBudgetId(initial?.id ?? "");
    setBudgetCategory(initial?.category ?? EXPENSE_CATEGORIES[0]);
    setBudgetLimit(initial ? minorToInput(initial.limitMinor, initial.currencyCode) : "");
    setBudgetMonth(initial?.month ?? month);
    setError("");
    setBudgetDialog(initial ?? "new");
  }

  async function submitBudget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace) return;
    const limitMinor = parseAmountToMinorUnits(budgetLimit, workspace.ledgerCurrencyCode);
    if (limitMinor === null) {
      setError("Enter a positive budget limit using the ledger currency's decimal precision.");
      return;
    }
    try {
      const next = saveLedgerBudget(workspace, {
        id: budgetId || newId("budget"),
        category: budgetCategory,
        month: budgetMonth,
        limitMinor,
      });
      if (await persist(next, "Budget saved in the financial ledger.")) setBudgetDialog(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The budget could not be saved.");
    }
  }

  async function removeBudget(budget: WorkspaceBudgetV2) {
    if (!workspace || !window.confirm("Remove the " + budget.category + " budget for " + budget.month + "?")) return;
    try {
      await persist(deleteLedgerBudget(workspace, budget.id), "Budget removed.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The budget could not be removed.");
    }
  }

  function openGoal(initial?: WorkspaceGoalV2) {
    setGoalId(initial?.id ?? "");
    setGoalTitle(initial?.title ?? "");
    setGoalTarget(initial ? minorToInput(initial.targetMinor, initial.currencyCode) : "");
    setGoalCurrency(initial?.currencyCode ?? workspace?.ledgerCurrencyCode ?? "BDT");
    setGoalDate(initial?.targetDate ?? "");
    setError("");
    setGoalDialog(initial ?? "new");
  }

  async function submitGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace) return;
    const currency = goalDialog === "new" ? goalCurrency : (goalDialog as WorkspaceGoalV2).currencyCode;
    const targetMinor = parseAmountToMinorUnits(goalTarget, currency);
    if (targetMinor === null) {
      setError("Enter a positive target using the goal currency's decimal precision.");
      return;
    }
    try {
      const next = goalDialog === "new"
        ? createLedgerGoal(workspace, {
            id: newId("goal"),
            title: goalTitle.trim(),
            targetMinor,
            currencyCode: currency,
            targetDate: goalDate,
            createdAt: todayISO(),
          })
        : updateLedgerGoal(workspace, goalId, {
            title: goalTitle.trim(),
            targetMinor,
            targetDate: goalDate,
          });
      if (await persist(next, goalDialog === "new" ? "Savings goal created with its own ledger reserve." : "Savings goal updated.")) setGoalDialog(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The savings goal could not be saved.");
    }
  }

  async function connectLegacyGoal(goal: WorkspaceGoalV2) {
    if (!workspace || goal.accountId) return;
    try {
      const next = linkLegacyGoalToLedger(workspace, goal.id);
      if (await persist(next, "A live reserve account was created. The old saved figure remains labelled as historical.")) {
        
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The goal could not be connected.");
    }
  }

  function openMovement(goal: WorkspaceGoalV2, direction: "deposit" | "withdraw") {
    if (!goal.accountId) {
      setError("Connect this goal to the ledger before moving money.");
      return;
    }
    if (userAssetAccounts.length === 0) {
      setError("Create a real cash or bank account before moving money into a goal.");
      return;
    }
    setMovementGoal(goal);
    setMovementDirection(direction);
    setOtherAccountId(userAssetAccounts[0].id);
    setOtherAmount("");
    setGoalAmount("");
    setMovementDate(todayISO());
    setOtherRateInput("");
    setGoalRateInput("");
    setMovementError("");
  }

  const selectedOtherAccount = userAssetAccounts.find((account) => account.id === otherAccountId);
  const selectedGoalAccount = workspace && movementGoal?.accountId
    ? workspace.accounts.find((account) => account.id === movementGoal.accountId)
    : undefined;

  function makeRate(account: LedgerAccount, value: string, date: string, label: string): ExchangeRateQuote | null {
    if (!workspace) return null;
    if (account.currencyCode === workspace.ledgerCurrencyCode) {
      return {
        id: newId("rate"),
        baseCurrencyCode: account.currencyCode,
        quoteCurrencyCode: workspace.ledgerCurrencyCode,
        rateNumerator: 1,
        rateDenominator: 1,
        effectiveAt: date,
        source: "identity-goal-movement",
      };
    }
    const rational = parseRateToRational(value);
    if (!rational) {
      setMovementError("Enter a valid " + label + " exchange rate.");
      return null;
    }
    return {
      id: newId("rate"),
      baseCurrencyCode: account.currencyCode,
      quoteCurrencyCode: workspace.ledgerCurrencyCode,
      rateNumerator: rational.numerator,
      rateDenominator: rational.denominator,
      effectiveAt: date,
      source: "manual-goal-movement",
    };
  }

  async function submitMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace || !movementGoal || !selectedOtherAccount || !selectedGoalAccount) return;
    const otherAmountMinor = parseAmountToMinorUnits(otherAmount, selectedOtherAccount.currencyCode);
    const goalAmountMinor = parseAmountToMinorUnits(goalAmount, movementGoal.currencyCode);
    if (otherAmountMinor === null || goalAmountMinor === null) {
      setMovementError("Enter valid positive amounts in both account currencies.");
      return;
    }
    if (selectedOtherAccount.currencyCode === movementGoal.currencyCode && otherAmountMinor !== goalAmountMinor) {
      setMovementError("Same-currency goal movements must use equal amounts.");
      return;
    }
    const otherRate = makeRate(selectedOtherAccount, otherRateInput, movementDate, "account");
    if (!otherRate) return;
    const goalRate = makeRate(selectedGoalAccount, goalRateInput, movementDate, "goal");
    if (!goalRate) return;
    try {
      const next = postGoalMovement(workspace, {
        goalId: movementGoal.id,
        direction: movementDirection,
        otherAccountId: selectedOtherAccount.id,
        otherAmountMinor,
        goalAmountMinor,
        date: movementDate,
        otherRate,
        goalRate,
        entryId: newId("goal-transfer"),
      });
      if (await persist(next, movementDirection === "deposit" ? "Money moved into your savings reserve." : "Money moved out of your savings reserve.")) setMovementGoal(null);
    } catch (reason) {
      setMovementError(reason instanceof Error ? reason.message : "The goal movement could not be posted.");
    }
  }

  async function archiveGoal(goal: WorkspaceGoalV2) {
    if (!workspace || !window.confirm("Archive “" + goal.title + "”? Only goals with a zero live balance can be archived.")) return;
    try {
      await persist(archiveLedgerGoal(workspace, goal.id), "Savings goal archived.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The goal could not be archived.");
    }
  }

  if (loading || !workspace) {
    return <section className="panel accounts-loading"><span className="accounts-spinner" /><strong>{loading ? "Opening your planning ledger…" : "Planning ledger unavailable"}</strong>{error && <p role="alert">{error}</p>}</section>;
  }

  const pendingLegacyCount = legacyWorkspace.transactions.length + legacyWorkspace.budgets.length + legacyWorkspace.goals.length;
  const showLegacyImport = pendingLegacyCount > 0 && !workspace.migration && workspace.ledgerCurrencyCode === "BDT";

  return (
    <div className="ledger-planning-page">
      {error && <div className="storage-warning" role="alert"><CircleAlert size={17} /><span>{error}</span></div>}
      {showLegacyImport && (
        <section className="legacy-import-banner">
          <span className="legacy-import-icon"><Download size={18} /></span>
          <div className="legacy-import-copy">
            <strong>Bring your earlier BDT plans into the ledger</strong>
            <p>{legacyWorkspace.budgets.length} budgets and {legacyWorkspace.goals.length} savings goals can be copied. Old saved amounts remain historical until linked to real accounts.</p>
          </div>
          <button className="button-secondary" disabled={busy} onClick={() => void importLegacy()} type="button">Import legacy plans</button>
        </section>
      )}

      {mode === "budgets" ? (
        <>
          <section className="ledger-planning-summary">
            <article className="ledger-summary-card"><span>Budgeted · {workspace.ledgerCurrencyCode}</span><strong>{formatMinorUnits(budgetRows.reduce((sum, row) => sum + row.limitMinor, 0), workspace.ledgerCurrencyCode)}</strong></article>
            <article className="ledger-summary-card"><span>Spent</span><strong>{formatMinorUnits(budgetRows.reduce((sum, row) => sum + row.spent, 0), workspace.ledgerCurrencyCode)}</strong></article>
            <article className="ledger-summary-card"><span>Remaining</span><strong>{formatMinorUnits(budgetRows.reduce((sum, row) => sum + row.remaining, 0), workspace.ledgerCurrencyCode)}</strong></article>
          </section>
          <section className="panel data-panel ledger-planning-panel">
            <div className="ledger-planning-toolbar">
              <div><p className="eyebrow">FUNCTIONAL CURRENCY PLAN</p><h2>Budgets <span>{budgetRows.length}</span></h2></div>
              <div className="ledger-planning-actions">
                <label className="month-select"><CalendarDays size={15} /><input type="month" value={month} onChange={(event) => setMonth(event.target.value)} aria-label="Budget month" /></label>
                <button className="button-primary" onClick={() => openBudget()} type="button"><Plus size={15} />Set budget</button>
              </div>
            </div>
            {budgetRows.length === 0 ? (
              <div className="empty-state"><span className="empty-icon"><Wallet size={22} /></span><strong>No budgets for this month</strong><p>Set category limits in {workspace.ledgerCurrencyCode}. Spending is calculated from posted ledger transactions.</p></div>
            ) : (
              <div className="ledger-budget-grid">
                {budgetRows.map((row) => {
                  const percent = row.limitMinor > 0 ? Math.round(row.spent / row.limitMinor * 100) : 0;
                  const status = row.spent > row.limitMinor ? "over" : percent >= 85 ? "near" : "good";
                  return (
                    <article className="panel ledger-budget-card" key={row.id}>
                      <div className="ledger-planning-card-top"><strong>{row.category}</strong><div className="row-actions"><button className="icon-button" onClick={() => openBudget(row)} type="button" aria-label={"Edit " + row.category}>Edit</button><button className="icon-button danger-icon" onClick={() => void removeBudget(row)} type="button" aria-label={"Remove " + row.category}><Trash2 size={14} /></button></div></div>
                      <strong className="ledger-budget-amount">{formatMinorUnits(row.spent, row.currencyCode)} <small>of {formatMinorUnits(row.limitMinor, row.currencyCode)}</small></strong>
                      <div className="progress-track budget-progress"><span className={status} style={{ width: Math.min(100, percent) + "%" }} /></div>
                      <div className="budget-status"><span className={"status-pill " + status}>{status === "over" ? "Over limit" : status === "near" ? "Close to limit" : "On track"}</span><strong>{percent}%</strong></div>
                      <p className="budget-remaining">{formatMinorUnits(Math.abs(row.remaining), row.currencyCode)} {row.remaining >= 0 ? "remaining" : "above limit"}</p>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      ) : (
        <>
          <section className="ledger-planning-summary">
            <article className="ledger-summary-card"><span>Active goals</span><strong>{goalRows.length}</strong></article>
            <article className="ledger-summary-card"><span>Live reserves</span><strong>{goalRows.filter((goal) => Boolean(goal.accountId)).length}</strong></article>
            <article className="ledger-summary-card"><span>Unlinked legacy goals</span><strong>{goalRows.filter((goal) => !goal.accountId).length}</strong></article>
          </section>
          <section className="ledger-goals-toolbar">
            <div><p className="eyebrow">SAVINGS WITH A REAL LEDGER TRAIL</p><h2>Savings goals</h2></div>
            <button className="button-primary" onClick={() => openGoal()} type="button"><Plus size={15} />Create goal</button>
          </section>
          {userAssetAccounts.length === 0 && <section className="legacy-reconciliation-notice"><CircleAlert size={17} /><span><strong>Connect a real account.</strong> Create a cash or bank account before funding a savings goal.</span><button className="button-secondary" onClick={onOpenAccounts} type="button">Open Accounts</button></section>}
          {goalRows.length === 0 ? (
            <section className="panel"><div className="empty-state"><span className="empty-icon"><Target size={22} /></span><strong>Give your next milestone a home</strong><p>Create a goal with its own currency-denominated reserve account. Deposits and withdrawals will be real journal transfers.</p></div></section>
          ) : (
            <div className="ledger-goal-grid">
              {goalRows.map((goal) => {
                const percent = Math.min(100, Math.round(goal.balanceMinor / goal.targetMinor * 100));
                return (
                  <article className="panel ledger-goal-card" key={goal.id}>
                    <div className="ledger-planning-card-top"><span className="goal-icon"><Goal size={18} /></span><div className="row-actions"><button className="icon-button" onClick={() => openGoal(goal)} type="button" aria-label={"Edit " + goal.title}>Edit</button><button className="icon-button danger-icon" onClick={() => void archiveGoal(goal)} type="button" aria-label={"Archive " + goal.title}><Trash2 size={14} /></button></div></div>
                    <p className="goal-title">{goal.title}</p>
                    <div className="goal-progress-label"><strong>{percent}%</strong><span>{goal.targetDate ? "Target " + goal.targetDate : "No target date"} · {goal.currencyCode}</span></div>
                    <div className="progress-track goal-progress"><span style={{ width: percent + "%" }} /></div>
                    <div className="goal-totals"><div><small>{goal.accountId ? "In reserve account" : "Legacy saved figure"}</small><strong>{formatMinorUnits(goal.balanceMinor, goal.currencyCode)}</strong></div><div><small>Target</small><strong>{formatMinorUnits(goal.targetMinor, goal.currencyCode)}</strong></div></div>
                    {goal.legacySavedMinor !== undefined && goal.legacySavedMinor > 0 && <p className="legacy-goal-footnote">Previously tracked: {formatMinorUnits(goal.legacySavedMinor, goal.currencyCode)}. Historical figure, not included in the live reserve.</p>}
                    <div className="goal-card-footer">
                      <span>{goal.targetMinor > goal.balanceMinor ? formatMinorUnits(goal.targetMinor - goal.balanceMinor, goal.currencyCode) + " to go" : "Target reached"}</span>
                      {goal.accountId ? <div className="row-actions"><button className="button-secondary compact" onClick={() => openMovement(goal, "deposit")} type="button"><ArrowDownLeft size={14} />Add money</button><button className="button-secondary compact" onClick={() => openMovement(goal, "withdraw")} type="button"><ArrowUpRight size={14} />Withdraw</button></div> : <button className="button-secondary compact" disabled={busy} onClick={() => void connectLegacyGoal(goal)} type="button"><Landmark size={14} />Connect to ledger</button>}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {budgetDialog && (
        <div className="modal-backdrop"><section className="dialog dialog-narrow" role="dialog" aria-modal="true" aria-labelledby="planning-budget-title">
          <div className="dialog-heading"><div><p className="eyebrow">MONTHLY PLAN</p><h2 id="planning-budget-title">{budgetDialog === "new" ? "Set a budget" : "Edit budget"}</h2></div><button className="icon-button" onClick={() => setBudgetDialog(null)} type="button" aria-label="Close"><X size={18} /></button></div>
          <form onSubmit={(event) => void submitBudget(event)}>
            <Field label="Category"><select value={budgetCategory} onChange={(event) => setBudgetCategory(event.target.value)}>{EXPENSE_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></Field>
            <Field label={"Monthly limit (" + workspace.ledgerCurrencyCode + ")"}><input inputMode="decimal" value={budgetLimit} onChange={(event) => setBudgetLimit(event.target.value)} placeholder="0.00" /></Field>
            <Field label="Month"><input type="month" value={budgetMonth} onChange={(event) => setBudgetMonth(event.target.value)} /></Field>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="dialog-actions"><button className="button-secondary" onClick={() => setBudgetDialog(null)} type="button">Cancel</button><button className="button-primary" disabled={busy} type="submit">Save budget</button></div>
          </form>
        </section></div>
      )}

      {goalDialog && (
        <div className="modal-backdrop"><section className="dialog dialog-narrow" role="dialog" aria-modal="true" aria-labelledby="planning-goal-title">
          <div className="dialog-heading"><div><p className="eyebrow">SAVINGS PLAN</p><h2 id="planning-goal-title">{goalDialog === "new" ? "Create a goal" : "Edit goal"}</h2></div><button className="icon-button" onClick={() => setGoalDialog(null)} type="button" aria-label="Close"><X size={18} /></button></div>
          <form onSubmit={(event) => void submitGoal(event)}>
            <Field label="Goal name"><input maxLength={120} value={goalTitle} onChange={(event) => setGoalTitle(event.target.value)} placeholder="e.g. Emergency fund" /></Field>
            <div className="ledger-form-grid">
              <Field label={"Target (" + (goalDialog === "new" ? goalCurrency : (goalDialog as WorkspaceGoalV2).currencyCode) + ")"}><input inputMode="decimal" value={goalTarget} onChange={(event) => setGoalTarget(event.target.value)} placeholder="0.00" /></Field>
              <Field label="Currency"><select value={goalDialog === "new" ? goalCurrency : (goalDialog as WorkspaceGoalV2).currencyCode} disabled={goalDialog !== "new"} onChange={(event) => setGoalCurrency(event.target.value as CurrencyCode)}>{listSupportedCurrencies().map((currency) => <option key={currency.code} value={currency.code}>{currency.code} · {currency.name}</option>)}</select></Field>
            </div>
            <Field label="Target date (optional)"><input type="date" value={goalDate} onChange={(event) => setGoalDate(event.target.value)} /></Field>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="dialog-actions"><button className="button-secondary" onClick={() => setGoalDialog(null)} type="button">Cancel</button><button className="button-primary" disabled={busy} type="submit">Save goal</button></div>
          </form>
        </section></div>
      )}

      {movementGoal && selectedOtherAccount && selectedGoalAccount && (
        <div className="modal-backdrop"><section className="dialog ledger-dialog" role="dialog" aria-modal="true" aria-labelledby="goal-movement-title">
          <div className="dialog-heading"><div><p className="eyebrow">{movementDirection === "deposit" ? "FUND YOUR GOAL" : "MOVE MONEY OUT"}</p><h2 id="goal-movement-title">{movementDirection === "deposit" ? "Add money to " : "Withdraw from "}{movementGoal.title}</h2></div><button className="icon-button" onClick={() => setMovementGoal(null)} type="button" aria-label="Close"><X size={18} /></button></div>
          <form onSubmit={(event) => void submitMovement(event)}>
            <Field label={movementDirection === "deposit" ? "From account" : "To account"}><select value={otherAccountId} onChange={(event) => setOtherAccountId(event.target.value)}>{userAssetAccounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currencyCode}</option>)}</select></Field>
            <div className="ledger-form-grid">
              <Field label={"Account amount (" + selectedOtherAccount.currencyCode + ")"}><input inputMode="decimal" value={otherAmount} onChange={(event) => setOtherAmount(event.target.value)} placeholder="0.00" /></Field>
              <Field label={"Goal amount (" + movementGoal.currencyCode + ")"}><input inputMode="decimal" value={goalAmount} onChange={(event) => setGoalAmount(event.target.value)} placeholder="0.00" /></Field>
            </div>
            {selectedOtherAccount.currencyCode !== workspace.ledgerCurrencyCode && <Field label={"1 " + selectedOtherAccount.currencyCode + " = ? " + workspace.ledgerCurrencyCode}><input inputMode="decimal" value={otherRateInput} onChange={(event) => setOtherRateInput(event.target.value)} placeholder="Manual dated rate" /></Field>}
            {movementGoal.currencyCode !== workspace.ledgerCurrencyCode && <Field label={"1 " + movementGoal.currencyCode + " = ? " + workspace.ledgerCurrencyCode}><input inputMode="decimal" value={goalRateInput} onChange={(event) => setGoalRateInput(event.target.value)} placeholder="Manual dated rate" /></Field>}
            <Field label="Movement date"><input type="date" max={todayISO()} value={movementDate} onChange={(event) => setMovementDate(event.target.value)} /></Field>
            <p className="ledger-dialog-note"><ShieldCheck size={15} />This is a real account-to-account transfer. It does not create income or expense. Any valuation difference is recorded in the FX adjustment account.</p>
            {movementError && <p className="form-error" role="alert">{movementError}</p>}
            <div className="dialog-actions"><button className="button-secondary" onClick={() => setMovementGoal(null)} type="button">Cancel</button><button className="button-primary" disabled={busy} type="submit">{movementDirection === "deposit" ? "Record deposit" : "Record withdrawal"}</button></div>
          </form>
        </section></div>
      )}
    </div>
  );
}
