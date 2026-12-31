import { useEffect, useMemo, useRef, useState, type FormEvent, type ChangeEvent, type ReactNode } from "react";
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CalendarDays,
  ChartPie,
  Check,
  ChevronDown,
  CircleAlert,
  Download,
  FileJson,
  Filter,
  Flag,
  Landmark,
  LayoutDashboard,
  Menu,
  Pencil,
  Plus,
  ReceiptText,
  Search,
  Settings2,
  ShieldCheck,
  Target,
  Trash2,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import type { EChartsOption } from "echarts";
import ChartFrame from "./components/ChartFrame";
import AccountsPage from "./components/AccountsPage";
import {
  EMPTY_WORKSPACE,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  makeBackup,
  validateWorkspaceBackup,
  type Budget,
  type Goal,
  type Transaction,
  type WorkspaceData,
} from "./data/model";
import { formatMoney, parseMoneyToPoisha } from "./lib/money";
import { loadWorkspace, saveWorkspace } from "./lib/storage";

type PageId = "overview" | "transactions" | "accounts" | "budgets" | "goals" | "reports" | "settings";
type SaveState = "loading" | "saving" | "saved" | "error";

const navigation: { id: PageId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "transactions", label: "Transactions", icon: ReceiptText },
  { id: "accounts", label: "Accounts", icon: Landmark },
  { id: "budgets", label: "Budgets", icon: ChartPie },
  { id: "goals", label: "Savings goals", icon: Target },
  { id: "reports", label: "Reports", icon: Activity },
  { id: "settings", label: "Settings", icon: Settings2 },
];

function todayISO(): string {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return date.getFullYear() + "-" + month + "-" + day;
}

function currentMonth(): string {
  return todayISO().slice(0, 7);
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "tf-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
}

function dateLabel(value: string): string {
  return new Intl.DateTimeFormat("en-BD", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value + "T00:00:00"));
}

function monthLabel(value: string): string {
  if (!/^\d{4}-\d{2}$/.test(value)) return value;
  return new Intl.DateTimeFormat("en-BD", { month: "long", year: "numeric" }).format(
    new Date(value + "-01T00:00:00"),
  );
}


function totalFor(items: Transaction[], direction: "income" | "expense"): number {
  return items.reduce((total, item) => total + (item.direction === direction ? item.amountPoisha : 0), 0);
}

function sumByCategory(items: Transaction[]): { category: string; amountPoisha: number }[] {
  const totals = new Map<string, number>();
  for (const item of items) {
    if (item.direction === "expense") {
      totals.set(item.category, (totals.get(item.category) ?? 0) + item.amountPoisha);
    }
  }
  return [...totals.entries()]
    .map(([category, amountPoisha]) => ({ category, amountPoisha }))
    .sort((a, b) => b.amountPoisha - a.amountPoisha);
}

function makeCashFlowOption(items: Transaction[], month: string): EChartsOption {
  const [year, monthNumber] = month.split("-").map(Number);
  const dayCount = new Date(year, monthNumber, 0).getDate();
  const days = Array.from({ length: dayCount }, (_, index) => String(index + 1));
  const income = Array(dayCount).fill(0) as number[];
  const expenses = Array(dayCount).fill(0) as number[];

  for (const item of items) {
    if (item.date.slice(0, 7) !== month) continue;
    const day = Number(item.date.slice(8, 10)) - 1;
    if (day < 0 || day >= dayCount) continue;
    const target = item.direction === "income" ? income : expenses;
    target[day] += item.amountPoisha / 100;
  }

  return {
    animationDuration: 420,
    color: ["#267452", "#c17d67"],
    grid: { left: 8, right: 12, top: 18, bottom: 28, containLabel: true },
    tooltip: {
      trigger: "axis",
      backgroundColor: "#ffffff",
      borderColor: "#e5e9e4",
      textStyle: { color: "#24332a" },
      valueFormatter: (value: unknown) => formatMoney(Math.round(Number(value) * 100)),
    },
    legend: {
      top: 0,
      right: 8,
      itemWidth: 8,
      itemHeight: 8,
      textStyle: { color: "#738078", fontSize: 11 },
    },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: days,
      axisLine: { lineStyle: { color: "#e7ebe6" } },
      axisTick: { show: false },
      axisLabel: { color: "#89938c", fontSize: 10, interval: Math.max(0, Math.floor(dayCount / 8) - 1) },
    },
    yAxis: {
      type: "value",
      splitNumber: 3,
      axisLabel: {
        color: "#89938c",
        fontSize: 10,
        formatter: (value: number) => value >= 1000 ? (value / 1000) + "k" : String(value),
      },
      splitLine: { lineStyle: { color: "#edf0ec", type: "dashed" } },
    },
    series: [
      {
        name: "Income",
        type: "line",
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2.5, color: "#267452" },
        areaStyle: { color: "rgba(38,116,82,0.08)" },
        data: income,
      },
      {
        name: "Expenses",
        type: "line",
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2.5, color: "#c17d67" },
        areaStyle: { color: "rgba(193,125,103,0.05)" },
        data: expenses,
      },
    ],
  };
}

function MetricCard({
  label,
  amount,
  helper,
  icon: Icon,
  tone = "neutral",
}: {
  label: string;
  amount: string;
  helper: string;
  icon: typeof Wallet;
  tone?: "neutral" | "green" | "rose";
}) {
  return (
    <article className={"metric-card metric-" + tone}>
      <div className="metric-heading">
        <span>{label}</span>
        <span className="metric-icon"><Icon size={17} strokeWidth={1.8} /></span>
      </div>
      <strong className="metric-amount">{amount}</strong>
      <span className="metric-helper">{helper}</span>
    </article>
  );
}

function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="page-description">{description}</p>
      </div>
      {action}
    </div>
  );
}

function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: typeof ReceiptText;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon"><Icon size={22} /></span>
      <strong>{title}</strong>
      <p>{description}</p>
      {action}
    </div>
  );
}

function TransactionModal({
  initial,
  onClose,
  onSave,
}: {
  initial?: Transaction;
  onClose: () => void;
  onSave: (transaction: Transaction) => void;
}) {
  const [direction, setDirection] = useState<"income" | "expense">(initial?.direction ?? "expense");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [amount, setAmount] = useState(initial ? (initial.amountPoisha / 100).toFixed(2) : "");
  const [category, setCategory] = useState(initial?.category ?? "Food & groceries");
  const [date, setDate] = useState(initial?.date ?? todayISO());
  const [paymentMethod, setPaymentMethod] = useState(initial?.paymentMethod ?? "Cash");
  const [note, setNote] = useState(initial?.note ?? "");
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountPoisha = parseMoneyToPoisha(amount);
    if (!title.trim()) {
      setError("Add a short description so you can recognise this entry.");
      return;
    }
    if (amountPoisha === null) {
      setError("Enter a positive amount with no more than two decimal places.");
      return;
    }
    if (!date) {
      setError("Choose the date of this transaction.");
      return;
    }
    onSave({
      id: initial?.id ?? newId(),
      title: title.trim(),
      category,
      date,
      direction,
      amountPoisha,
      paymentMethod,
      note: note.trim(),
    });
  }

  const categories = direction === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div className="modal-backdrop">
      <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="transaction-dialog-title">
        <div className="dialog-heading">
          <div>
            <p className="eyebrow">{initial ? "UPDATE ENTRY" : "NEW ENTRY"}</p>
            <h2 id="transaction-dialog-title">{initial ? "Edit transaction" : "Add transaction"}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog" type="button"><X size={18} /></button>
        </div>
        <form onSubmit={submit}>
          <div className="segmented-switch">
            <button className={direction === "expense" ? "segment active expense" : "segment"} type="button" onClick={() => { setDirection("expense"); setCategory("Food & groceries"); }}>
              <ArrowUpRight size={15} /> Expense
            </button>
            <button className={direction === "income" ? "segment active income" : "segment"} type="button" onClick={() => { setDirection("income"); setCategory("Salary"); }}>
              <ArrowDownLeft size={15} /> Income
            </button>
          </div>
          <label className="field-label">Description
            <input autoFocus maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Monthly salary or groceries" />
          </label>
          <div className="field-grid">
            <label className="field-label">Amount (BDT)
              <div className="currency-input"><span>৳</span><input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></div>
            </label>
            <label className="field-label">Date
              <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
            </label>
          </div>
          <div className="field-grid">
            <label className="field-label">Category
              <select value={category} onChange={(event) => setCategory(event.target.value)}>
                {categories.map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            <label className="field-label">Paid through
              <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
                <option>Cash</option>
                <option>Bank account</option>
                <option>bKash</option>
                <option>Nagad</option>
                <option>Card</option>
                <option>Other</option>
              </select>
            </label>
          </div>
          <label className="field-label">Note <span className="optional-label">Optional</span>
            <textarea maxLength={500} rows={2} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add a little context..." />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="dialog-actions">
            <button className="button-secondary" type="button" onClick={onClose}>Cancel</button>
            <button className="button-primary" type="submit"><Check size={16} />{initial ? "Save changes" : "Save transaction"}</button>
          </div>
        </form>
        <p className="dialog-footnote"><ShieldCheck size={13} /> Saved only in this browser on this device.</p>
      </section>
    </div>
  );
}

function BudgetModal({
  initial,
  month,
  onClose,
  onSave,
}: {
  initial?: Budget;
  month: string;
  onClose: () => void;
  onSave: (budget: Budget) => void;
}) {
  const [category, setCategory] = useState(initial?.category ?? EXPENSE_CATEGORIES[0]);
  const [limit, setLimit] = useState(initial ? (initial.limitPoisha / 100).toFixed(2) : "");
  const [budgetMonth, setBudgetMonth] = useState(initial?.month ?? month);
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const limitPoisha = parseMoneyToPoisha(limit);
    if (limitPoisha === null) {
      setError("Enter a positive budget amount with up to two decimal places.");
      return;
    }
    if (!budgetMonth) {
      setError("Choose a month for this budget.");
      return;
    }
    onSave({ id: initial?.id ?? newId(), category, month: budgetMonth, limitPoisha });
  }

  return (
    <div className="modal-backdrop">
      <section className="dialog dialog-narrow" role="dialog" aria-modal="true" aria-labelledby="budget-dialog-title">
        <div className="dialog-heading">
          <div><p className="eyebrow">MONTHLY PLAN</p><h2 id="budget-dialog-title">{initial ? "Edit budget" : "Set a budget"}</h2></div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog" type="button"><X size={18} /></button>
        </div>
        <form onSubmit={submit}>
          <label className="field-label">Category
            <select value={category} onChange={(event) => setCategory(event.target.value)}>
              {EXPENSE_CATEGORIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <label className="field-label">Monthly limit (BDT)
            <div className="currency-input"><span>৳</span><input inputMode="decimal" value={limit} onChange={(event) => setLimit(event.target.value)} placeholder="0.00" /></div>
          </label>
          <label className="field-label">Month <input type="month" value={budgetMonth} onChange={(event) => setBudgetMonth(event.target.value)} /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="dialog-actions">
            <button className="button-secondary" type="button" onClick={onClose}>Cancel</button>
            <button className="button-primary" type="submit"><Check size={16} />Save budget</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function GoalModal({
  initial,
  onClose,
  onSave,
}: {
  initial?: Goal;
  onClose: () => void;
  onSave: (goal: Goal) => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [target, setTarget] = useState(initial ? (initial.targetPoisha / 100).toFixed(2) : "");
  const [saved, setSaved] = useState(initial ? (initial.savedPoisha / 100).toFixed(2) : "0");
  const [targetDate, setTargetDate] = useState(initial?.targetDate ?? "");
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const targetPoisha = parseMoneyToPoisha(target);
    const savedPoisha = saved.trim() === "0" || saved.trim() === "0.00" ? 0 : parseMoneyToPoisha(saved);
    if (!title.trim()) {
      setError("Give your goal a name.");
      return;
    }
    if (targetPoisha === null || savedPoisha === null) {
      setError("Enter valid target and saved amounts. Saved can be zero.");
      return;
    }
    onSave({
      id: initial?.id ?? newId(),
      title: title.trim(),
      targetPoisha,
      savedPoisha,
      targetDate,
      createdAt: initial?.createdAt ?? todayISO(),
    });
  }

  return (
    <div className="modal-backdrop">
      <section className="dialog dialog-narrow" role="dialog" aria-modal="true" aria-labelledby="goal-dialog-title">
        <div className="dialog-heading">
          <div><p className="eyebrow">SAVINGS PLAN</p><h2 id="goal-dialog-title">{initial ? "Edit goal" : "Create a goal"}</h2></div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog" type="button"><X size={18} /></button>
        </div>
        <form onSubmit={submit}>
          <label className="field-label">Goal name
            <input maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Emergency fund" />
          </label>
          <div className="field-grid">
            <label className="field-label">Target (BDT)
              <div className="currency-input"><span>৳</span><input inputMode="decimal" value={target} onChange={(event) => setTarget(event.target.value)} placeholder="50000" /></div>
            </label>
            <label className="field-label">Already saved (BDT)
              <div className="currency-input"><span>৳</span><input inputMode="decimal" value={saved} onChange={(event) => setSaved(event.target.value)} placeholder="0" /></div>
            </label>
          </div>
          <label className="field-label">Target date <span className="optional-label">Optional</span>
            <input type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="dialog-actions">
            <button className="button-secondary" type="button" onClick={onClose}>Cancel</button>
            <button className="button-primary" type="submit"><Check size={16} />Save goal</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function ContributionModal({
  goal,
  onClose,
  onSave,
}: {
  goal: Goal;
  onClose: () => void;
  onSave: (amountPoisha: number) => void;
}) {
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = parseMoneyToPoisha(amount);
    if (value === null || !Number.isSafeInteger(goal.savedPoisha + value)) {
      setError("Enter a valid positive contribution.");
      return;
    }
    onSave(value);
  }

  return (
    <div className="modal-backdrop">
      <section className="dialog dialog-narrow" role="dialog" aria-modal="true" aria-labelledby="contribution-dialog-title">
        <div className="dialog-heading">
          <div><p className="eyebrow">ADD PROGRESS</p><h2 id="contribution-dialog-title">{goal.title}</h2></div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog" type="button"><X size={18} /></button>
        </div>
        <p className="dialog-context">Currently saved: <strong>{formatMoney(goal.savedPoisha)}</strong></p>
        <form onSubmit={submit}>
          <label className="field-label">Contribution (BDT)
            <div className="currency-input"><span>৳</span><input autoFocus inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></div>
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="dialog-actions">
            <button className="button-secondary" type="button" onClick={onClose}>Cancel</button>
            <button className="button-primary" type="submit"><Plus size={16} />Add contribution</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function TransactionList({
  items,
  onEdit,
  onDelete,
}: {
  items: Transaction[];
  onEdit: (item: Transaction) => void;
  onDelete: (item: Transaction) => void;
}) {
  if (items.length === 0) {
    return <EmptyState icon={ReceiptText} title="Nothing here yet" description="Add a transaction or change your filters to see your activity." />;
  }

  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr><th>TRANSACTION</th><th>CATEGORY</th><th>DATE</th><th>METHOD</th><th className="right-align">AMOUNT</th><th aria-label="Actions" /></tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td>
                <div className="transaction-cell">
                  <span className={"transaction-symbol " + item.direction}>{item.direction === "income" ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}</span>
                  <span><strong>{item.title}</strong>{item.note && <small>{item.note}</small>}</span>
                </div>
              </td>
              <td><span className="category-tag">{item.category}</span></td>
              <td className="muted-cell">{dateLabel(item.date)}</td>
              <td className="muted-cell">{item.paymentMethod}</td>
              <td className={"amount-cell " + item.direction}>{item.direction === "income" ? "+" : "−"}{formatMoney(item.amountPoisha)}</td>
              <td>
                <div className="row-actions">
                  <button className="icon-button" onClick={() => onEdit(item)} type="button" aria-label={"Edit " + item.title}><Pencil size={15} /></button>
                  <button className="icon-button danger-icon" onClick={() => onDelete(item)} type="button" aria-label={"Delete " + item.title}><Trash2 size={15} /></button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function App() {
  const [activePage, setActivePage] = useState<PageId>("overview");
  const [workspace, setWorkspace] = useState<WorkspaceData>(EMPTY_WORKSPACE);
  const workspaceRef = useRef<WorkspaceData>(EMPTY_WORKSPACE);
  const [ready, setReady] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("loading");
  const [storageError, setStorageError] = useState("");
  const [notice, setNotice] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [transactionModal, setTransactionModal] = useState<Transaction | "new" | null>(null);
  const [budgetModal, setBudgetModal] = useState<Budget | "new" | null>(null);
  const [goalModal, setGoalModal] = useState<Goal | "new" | null>(null);
  const [contributionGoal, setContributionGoal] = useState<Goal | null>(null);
  const [search, setSearch] = useState("");
  const [transactionFilter, setTransactionFilter] = useState("all");
  const [budgetMonth, setBudgetMonth] = useState(currentMonth());
  const [reportMonth, setReportMonth] = useState(currentMonth());
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let mounted = true;
    loadWorkspace()
      .then((data) => {
        if (!mounted) return;
        workspaceRef.current = data;
        setWorkspace(data);
        setSaveState("saved");
      })
      .catch((error: unknown) => {
        if (!mounted) return;
        setStorageError(error instanceof Error ? error.message : "Could not open local storage.");
        setSaveState("error");
      })
      .finally(() => {
        if (mounted) setReady(true);
      });
    return () => { mounted = false; };
  }, []);

  function notify(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3400);
  }

  function commit(update: (current: WorkspaceData) => WorkspaceData) {
    const next = update(workspaceRef.current);
    workspaceRef.current = next;
    setWorkspace(next);
    setSaveState("saving");
    saveWorkspace(next)
      .then(() => {
        setSaveState("saved");
        setStorageError("");
      })
      .catch((error: unknown) => {
        setSaveState("error");
        setStorageError(error instanceof Error ? error.message : "The change could not be saved.");
      });
  }

  function navigate(page: PageId) {
    setActivePage(page);
    setMobileMenuOpen(false);
    setSearch("");
  }

  function saveTransaction(item: Transaction) {
    const exists = workspaceRef.current.transactions.some((current) => current.id === item.id);
    commit((current) => ({
      ...current,
      transactions: exists
        ? current.transactions.map((transaction) => transaction.id === item.id ? item : transaction)
        : [item, ...current.transactions],
    }));
    setTransactionModal(null);
    notify(exists ? "Transaction updated." : "Transaction saved on this device.");
  }

  function deleteTransaction(item: Transaction) {
    if (!window.confirm("Delete “" + item.title + "”? This cannot be undone unless you have a backup.")) return;
    commit((current) => ({ ...current, transactions: current.transactions.filter((transaction) => transaction.id !== item.id) }));
    notify("Transaction deleted.");
  }

  function saveBudget(item: Budget) {
    const duplicate = workspaceRef.current.budgets.find((budget) =>
      budget.category === item.category && budget.month === item.month && budget.id !== item.id,
    );
    commit((current) => ({
      ...current,
      budgets: duplicate
        ? current.budgets.map((budget) => budget.id === duplicate.id ? { ...item, id: duplicate.id } : budget)
        : current.budgets.some((budget) => budget.id === item.id)
          ? current.budgets.map((budget) => budget.id === item.id ? item : budget)
          : [...current.budgets, item],
    }));
    setBudgetModal(null);
    notify(duplicate ? "Existing category budget updated." : "Budget saved.");
  }

  function deleteBudget(item: Budget) {
    if (!window.confirm("Remove the " + item.category + " budget for " + monthLabel(item.month) + "?")) return;
    commit((current) => ({ ...current, budgets: current.budgets.filter((budget) => budget.id !== item.id) }));
    notify("Budget removed.");
  }

  function saveGoal(item: Goal) {
    commit((current) => ({
      ...current,
      goals: current.goals.some((goal) => goal.id === item.id)
        ? current.goals.map((goal) => goal.id === item.id ? item : goal)
        : [item, ...current.goals],
    }));
    setGoalModal(null);
    notify("Savings goal saved.");
  }

  function deleteGoal(item: Goal) {
    if (!window.confirm("Delete the “" + item.title + "” savings goal?")) return;
    commit((current) => ({ ...current, goals: current.goals.filter((goal) => goal.id !== item.id) }));
    notify("Savings goal deleted.");
  }

  function addContribution(amountPoisha: number) {
    if (!contributionGoal) return;
    const targetId = contributionGoal.id;
    commit((current) => ({
      ...current,
      goals: current.goals.map((goal) => goal.id === targetId
        ? { ...goal, savedPoisha: goal.savedPoisha + amountPoisha }
        : goal),
    }));
    setContributionGoal(null);
    notify("Contribution added to your goal.");
  }

  const monthTransactions = useMemo(
    () => workspace.transactions.filter((item) => item.date.slice(0, 7) === currentMonth()),
    [workspace.transactions],
  );
  const monthIncome = useMemo(() => totalFor(monthTransactions, "income"), [monthTransactions]);
  const monthExpenses = useMemo(() => totalFor(monthTransactions, "expense"), [monthTransactions]);
  const monthNet = monthIncome - monthExpenses;
  const chartOption = useMemo(
    () => makeCashFlowOption(workspace.transactions, currentMonth()),
    [workspace.transactions],
  );

  const filteredTransactions = useMemo(() => {
    const term = search.trim().toLowerCase();
    return [...workspace.transactions]
      .filter((item) => transactionFilter === "all" || item.direction === transactionFilter)
      .filter((item) => !term || [item.title, item.category, item.paymentMethod, item.note].some((value) => value.toLowerCase().includes(term)))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [workspace.transactions, search, transactionFilter]);

  const budgetRows = useMemo(() => workspace.budgets
    .filter((budget) => budget.month === budgetMonth)
    .map((budget) => {
      const spent = workspace.transactions
        .filter((item) => item.direction === "expense" && item.category === budget.category && item.date.slice(0, 7) === budget.month)
        .reduce((sum, item) => sum + item.amountPoisha, 0);
      return { ...budget, spent, remaining: budget.limitPoisha - spent };
    })
    .sort((a, b) => b.spent / b.limitPoisha - a.spent / a.limitPoisha), [workspace.budgets, workspace.transactions, budgetMonth]);

  const reportTransactions = useMemo(
    () => workspace.transactions.filter((item) => item.date.slice(0, 7) === reportMonth),
    [workspace.transactions, reportMonth],
  );
  const reportIncome = totalFor(reportTransactions, "income");
  const reportExpenses = totalFor(reportTransactions, "expense");
  const categorySpend = sumByCategory(reportTransactions);
  const recentTransactions = [...workspace.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);

  function exportJson() {
    const backup = makeBackup(workspaceRef.current);
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "takaflow-backup-" + todayISO() + ".json";
    anchor.click();
    URL.revokeObjectURL(url);
    notify("Your JSON backup has been prepared.");
  }

  function exportCsv() {
    const rows = [
      ["Date", "Description", "Type", "Category", "Payment method", "Amount (BDT)", "Note"],
      ...[...workspaceRef.current.transactions]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((item) => [
          item.date,
          item.title,
          item.direction,
          item.category,
          item.paymentMethod,
          (item.amountPoisha / 100).toFixed(2),
          item.note,
        ]),
    ];
    const csv = rows.map((row) => row.map((value) => '"' + String(value).replace(/"/g, '""') + '"').join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "takaflow-transactions-" + todayISO() + ".csv";
    anchor.click();
    URL.revokeObjectURL(url);
    notify("Transaction CSV exported.");
  }

  async function importJson(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 20 * 1024 * 1024) {
        notify("That backup is larger than the 20 MB import limit.");
        return;
      }
      const parsed: unknown = JSON.parse(await file.text());
      const restored = validateWorkspaceBackup(parsed);
      if (!restored) {
        notify("This file is not a valid TakaFlow backup.");
        return;
      }
      if (!window.confirm("Restore this backup? It will replace the data currently stored in this browser.")) return;
      commit(() => restored);
      notify("Backup restored. Your current workspace has been replaced.");
    } catch {
      notify("The selected file could not be read as a valid JSON backup.");
    } finally {
      event.target.value = "";
    }
  }

  function clearWorkspace() {
    if (!window.confirm("Permanently clear all transactions, budgets, and goals from this browser? Export a backup first if you may need these records.")) return;
    commit(() => ({
      schemaVersion: 1,
      transactions: [],
      budgets: [],
      goals: [],
    }));
    notify("This browser workspace has been cleared.");
  }

  const dateToday = new Intl.DateTimeFormat("en-BD", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  const pageMeta: Record<PageId, { eyebrow: string; title: string; description: string }> = {
    overview: { eyebrow: "YOUR FINANCES", title: "Your money, in focus.", description: "A clear view of what came in, what went out, and what matters next." },
    transactions: { eyebrow: "MONEY MOVEMENT", title: "Transactions", description: "Every taka in and out, recorded in one place." },
    accounts: { eyebrow: "WHERE MONEY LIVES", title: "Accounts", description: "Track assets, liabilities, transfers and statement balances across currencies." },
    budgets: { eyebrow: "SPENDING PLAN", title: "Budgets", description: "Set practical limits and see how your spending is tracking." },
    goals: { eyebrow: "LOOKING AHEAD", title: "Savings goals", description: "Give your longer-term plans a visible place to grow." },
    reports: { eyebrow: "THE BIG PICTURE", title: "Reports", description: "Understand the patterns in your recorded income and spending." },
    settings: { eyebrow: "YOUR DATA", title: "Settings", description: "Manage your local workspace and keep a portable backup." },
  };

  if (!ready) {
    return <div className="loading-screen"><span className="brand-mark">T</span><strong>TakaFlow</strong><p>Opening your private workspace…</p></div>;
  }

  return (
    <div className="app-shell">
      <aside className={mobileMenuOpen ? "sidebar mobile-open" : "sidebar"}>
        <div className="brand-lockup">
          <span className="brand-mark">T</span>
          <span className="brand-name">taka<span>flow</span></span>
          <button className="icon-button sidebar-close" aria-label="Close menu" onClick={() => setMobileMenuOpen(false)} type="button"><X size={18} /></button>
        </div>
        <div className="workspace-label">YOUR WORKSPACE <span>PERSONAL</span></div>
        <nav className="side-nav" aria-label="Main navigation">
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <button className={activePage === item.id ? "nav-item active" : "nav-item"} key={item.id} onClick={() => navigate(item.id)} type="button">
                <Icon size={18} strokeWidth={1.8} />
                <span>{item.label}</span>
                {item.id === "transactions" && workspace.transactions.length > 0 && <span className="nav-count">{workspace.transactions.length}</span>}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-spacer" />
        <div className="privacy-card">
          <span className="privacy-icon"><ShieldCheck size={17} /></span>
          <strong>Your money. Your rules.</strong>
          <p>Your records stay in this browser. No bank logins or payment credentials are collected.</p>
        </div>
        <div className="sidebar-profile">
          <span className="profile-avatar">T</span>
          <span><strong>Personal space</strong><small>{saveState === "error" ? "Storage needs attention" : "Stored on this device"}</small></span>
          <ChevronDown size={15} />
        </div>
      </aside>

      {mobileMenuOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileMenuOpen(false)} type="button" />}

      <main className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu-button" aria-label="Open menu" onClick={() => setMobileMenuOpen(true)} type="button"><Menu size={20} /></button>
            <div className="breadcrumb"><span>Personal space</span><b>/</b>{navigation.find((item) => item.id === activePage)?.label}</div>
          </div>
          <div className="topbar-actions">
            {activePage !== "accounts" && <span className={"save-indicator " + saveState}>
              <i />
              {saveState === "saving" ? "Saving" : saveState === "error" ? "Not saved" : "Saved on this device"}
            </span>}
            <span className="topbar-avatar">T</span>
          </div>
        </header>

        <div className="page-content">
          {storageError && (
            <div className="storage-warning" role="alert">
              <CircleAlert size={17} />
              <span><strong>Local storage needs attention.</strong> {storageError} Changes may not survive closing this tab.</span>
            </div>
          )}
          {notice && <div className="toast" role="status"><Check size={16} />{notice}<button aria-label="Dismiss" onClick={() => setNotice("")} type="button"><X size={15} /></button></div>}

          <div className="date-line"><CalendarDays size={14} />{dateToday}</div>
          <PageHeading
            eyebrow={pageMeta[activePage].eyebrow}
            title={pageMeta[activePage].title}
            description={pageMeta[activePage].description}
            action={activePage !== "settings" && activePage !== "accounts" ? (
              <button className="button-primary" onClick={() => {
                if (activePage === "budgets") setBudgetModal("new");
                else if (activePage === "goals") setGoalModal("new");
                else setTransactionModal("new");
              }} type="button">
                <Plus size={17} />{activePage === "budgets" ? "Create budget" : activePage === "goals" ? "New savings goal" : "Add transaction"}
              </button>
            ) : undefined}
          />

          {activePage === "overview" && (
            <>
              <div className="metrics-grid">
                <MetricCard label="Income this month" amount={formatMoney(monthIncome)} helper={monthLabel(currentMonth())} icon={ArrowDownLeft} tone="green" />
                <MetricCard label="Spending this month" amount={formatMoney(monthExpenses)} helper={monthLabel(currentMonth())} icon={ArrowUpRight} tone="rose" />
                <MetricCard label="Net cash flow" amount={(monthNet < 0 ? "−" : "") + formatMoney(Math.abs(monthNet))} helper="Income minus recorded spending" icon={Wallet} tone="neutral" />
                <MetricCard label="Transactions recorded" amount={String(workspace.transactions.length)} helper="Across all recorded dates" icon={ReceiptText} tone="neutral" />
              </div>

              {workspace.transactions.length === 0 && (
                <section className="welcome-card">
                  <div className="welcome-copy">
                    <span className="welcome-symbol"><Banknote size={21} /></span>
                    <p className="eyebrow">A FRESH START</p>
                    <h2>Give your money a clear starting point.</h2>
                    <p>Add your first income or expense. Your dashboard, budgets, and reports will grow from the records you enter.</p>
                    <button className="button-primary" onClick={() => setTransactionModal("new")} type="button"><Plus size={16} />Record your first transaction</button>
                  </div>
                  <div className="welcome-art" aria-hidden="true">
                    <span className="art-ring ring-one" />
                    <span className="art-ring ring-two" />
                    <span className="art-card"><small>YOUR RECORDS</small><strong>৳</strong><i>One step at a time</i></span>
                  </div>
                </section>
              )}

              <div className="overview-grid">
                <section className="panel chart-panel">
                  <div className="panel-heading">
                    <div><p className="eyebrow">CASH FLOW</p><h2>Income vs. expenses</h2></div>
                    <span className="panel-period">{monthLabel(currentMonth())}</span>
                  </div>
                  {monthTransactions.length === 0 ? (
                    <div className="chart-empty"><span><Activity size={20} /></span><strong>Your cash flow will appear here.</strong><p>Record a transaction to start seeing the month take shape.</p></div>
                  ) : (
                    <ChartFrame option={chartOption} height={250} ariaLabel="Recorded daily income and expenses for this month" />
                  )}
                  <div className="chart-caption"><span><i className="legend-dot income-dot" />Income</span><span><i className="legend-dot expense-dot" />Expenses</span><small>Based on recorded transactions only</small></div>
                </section>

                <section className="panel budget-snapshot">
                  <div className="panel-heading">
                    <div><p className="eyebrow">SPENDING LIMITS</p><h2>Budget snapshot</h2></div>
                    <button className="text-link" onClick={() => navigate("budgets")} type="button">View all <span>→</span></button>
                  </div>
                  {budgetRows.length === 0 ? (
                    <EmptyState icon={ChartPie} title="No budgets set" description="Create a monthly limit to keep an eye on a spending category." action={<button className="button-secondary compact" onClick={() => setBudgetModal("new")} type="button"><Plus size={14} />Set a budget</button>} />
                  ) : (
                    <div className="snapshot-list">
                      {budgetRows.slice(0, 4).map((row) => {
                        const percent = Math.min(100, Math.round(row.spent / row.limitPoisha * 100));
                        return (
                          <div className="snapshot-item" key={row.id}>
                            <div className="snapshot-top"><strong>{row.category}</strong><span>{formatMoney(row.spent)} <small>/ {formatMoney(row.limitPoisha)}</small></span></div>
                            <div className="progress-track"><span className={row.spent > row.limitPoisha ? "over" : ""} style={{ width: percent + "%" }} /></div>
                            <small className="snapshot-caption">{row.remaining >= 0 ? formatMoney(row.remaining) + " left" : formatMoney(Math.abs(row.remaining)) + " over budget"}</small>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>

              <div className="overview-bottom">
                <section className="panel recent-panel">
                  <div className="panel-heading">
                    <div><p className="eyebrow">LATEST ACTIVITY</p><h2>Recent transactions</h2></div>
                    <button className="text-link" onClick={() => navigate("transactions")} type="button">See all <span>→</span></button>
                  </div>
                  {recentTransactions.length === 0 ? (
                    <EmptyState icon={ReceiptText} title="No activity recorded" description="Your latest entries will appear here." />
                  ) : (
                    <div className="recent-list">
                      {recentTransactions.map((item) => (
                        <div className="recent-row" key={item.id}>
                          <span className={"transaction-symbol " + item.direction}>{item.direction === "income" ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}</span>
                          <span className="recent-description"><strong>{item.title}</strong><small>{item.category} · {dateLabel(item.date)}</small></span>
                          <strong className={"recent-amount " + item.direction}>{item.direction === "income" ? "+" : "−"}{formatMoney(item.amountPoisha)}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="panel goals-snapshot">
                  <div className="panel-heading">
                    <div><p className="eyebrow">FUTURE YOU</p><h2>Savings goals</h2></div>
                    <button className="text-link" onClick={() => navigate("goals")} type="button">View all <span>→</span></button>
                  </div>
                  {workspace.goals.length === 0 ? (
                    <EmptyState icon={Flag} title="Nothing set aside yet" description="Create a goal and track your progress as you save." action={<button className="button-secondary compact" onClick={() => setGoalModal("new")} type="button"><Plus size={14} />Create a goal</button>} />
                  ) : (
                    <div className="goal-mini-list">
                      {workspace.goals.slice(0, 3).map((goal) => {
                        const percent = Math.min(100, Math.round(goal.savedPoisha / goal.targetPoisha * 100));
                        return (
                          <div className="goal-mini" key={goal.id}>
                            <div className="snapshot-top"><strong>{goal.title}</strong><span>{percent}%</span></div>
                            <div className="progress-track"><span style={{ width: percent + "%" }} /></div>
                            <small>{formatMoney(goal.savedPoisha)} saved of {formatMoney(goal.targetPoisha)}</small>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
              <p className="data-footnote"><ShieldCheck size={14} /> This dashboard uses only transactions you have recorded. It does not connect to banks or wallets.</p>
            </>
          )}

          {activePage === "transactions" && (
            <section className="panel data-panel">
              <div className="table-toolbar">
                <label className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search description, category, note..." /></label>
                <label className="filter-field"><Filter size={15} /><select value={transactionFilter} onChange={(event) => setTransactionFilter(event.target.value)}><option value="all">All entries</option><option value="income">Income</option><option value="expense">Expenses</option></select></label>
                <span className="result-count">{filteredTransactions.length} records</span>
              </div>
              <TransactionList items={filteredTransactions} onEdit={(item) => setTransactionModal(item)} onDelete={deleteTransaction} />
            </section>
          )}

          {activePage === "accounts" && <AccountsPage legacyWorkspace={workspace} onNotice={notify} />}

          {activePage === "budgets" && (
            <>
              <div className="period-toolbar">
                <label className="month-select"><CalendarDays size={16} /><input aria-label="Budget month" type="month" value={budgetMonth} onChange={(event) => setBudgetMonth(event.target.value)} /></label>
                <span className="period-note">Budgets are tracked against expenses recorded in the selected month.</span>
              </div>
              {budgetRows.length === 0 ? (
                <section className="panel"><EmptyState icon={ChartPie} title="No budgets for this month" description="Give one spending category a limit. You can adjust it whenever your plans change." action={<button className="button-primary" onClick={() => setBudgetModal("new")} type="button"><Plus size={16} />Create your first budget</button>} /></section>
              ) : (
                <>
                  <div className="budget-summary-grid">
                    <MetricCard label="Planned spending" amount={formatMoney(budgetRows.reduce((sum, item) => sum + item.limitPoisha, 0))} helper={monthLabel(budgetMonth)} icon={Flag} tone="neutral" />
                    <MetricCard label="Recorded spending" amount={formatMoney(budgetRows.reduce((sum, item) => sum + item.spent, 0))} helper="Across budgeted categories" icon={ArrowUpRight} tone="rose" />
                    <MetricCard label="Remaining" amount={formatMoney(budgetRows.reduce((sum, item) => sum + item.remaining, 0))} helper="Can be negative when over budget" icon={Wallet} tone="green" />
                  </div>
                  <div className="budget-grid">
                    {budgetRows.map((item) => {
                      const percent = Math.round(item.spent / item.limitPoisha * 100);
                      const status = item.spent > item.limitPoisha ? "over" : percent >= 85 ? "near" : "good";
                      return (
                        <article className="panel budget-card" key={item.id}>
                          <div className="budget-card-top">
                            <span className="budget-category-icon"><ChartPie size={18} /></span>
                            <div className="row-actions">
                              <button className="icon-button" onClick={() => setBudgetModal(item)} type="button" aria-label={"Edit " + item.category + " budget"}><Pencil size={15} /></button>
                              <button className="icon-button danger-icon" onClick={() => deleteBudget(item)} type="button" aria-label={"Delete " + item.category + " budget"}><Trash2 size={15} /></button>
                            </div>
                          </div>
                          <p className="budget-category-name">{item.category}</p>
                          <strong className="budget-amount">{formatMoney(item.spent)} <small>of {formatMoney(item.limitPoisha)}</small></strong>
                          <div className="progress-track budget-progress"><span className={status} style={{ width: Math.min(100, percent) + "%" }} /></div>
                          <div className="budget-status"><span className={"status-pill " + status}>{item.spent > item.limitPoisha ? "Over limit" : percent >= 85 ? "Close to limit" : "On track"}</span><strong>{percent}%</strong></div>
                          <p className="budget-remaining">{item.remaining >= 0 ? formatMoney(item.remaining) + " remaining" : formatMoney(Math.abs(item.remaining)) + " above limit"}</p>
                        </article>
                      );
                    })}
                  </div>
                </>
              )}
            </>
          )}

          {activePage === "goals" && (
            workspace.goals.length === 0 ? (
              <section className="panel"><EmptyState icon={Target} title="Your next milestone starts here" description="Create a savings target, add contributions, and watch your progress build over time." action={<button className="button-primary" onClick={() => setGoalModal("new")} type="button"><Plus size={16} />Create a savings goal</button>} /></section>
            ) : (
              <div className="goal-grid">
                {workspace.goals.map((goal) => {
                  const percent = Math.min(100, Math.round(goal.savedPoisha / goal.targetPoisha * 100));
                  const remaining = Math.max(0, goal.targetPoisha - goal.savedPoisha);
                  return (
                    <article className="panel goal-card" key={goal.id}>
                      <div className="goal-card-top">
                        <span className="goal-icon"><Target size={19} /></span>
                        <div className="row-actions">
                          <button className="icon-button" onClick={() => setGoalModal(goal)} type="button" aria-label={"Edit " + goal.title}><Pencil size={15} /></button>
                          <button className="icon-button danger-icon" onClick={() => deleteGoal(goal)} type="button" aria-label={"Delete " + goal.title}><Trash2 size={15} /></button>
                        </div>
                      </div>
                      <p className="goal-title">{goal.title}</p>
                      <div className="goal-progress-label"><strong>{percent}%</strong><span>{goal.targetDate ? "Target " + dateLabel(goal.targetDate) : "No target date"}</span></div>
                      <div className="progress-track goal-progress"><span style={{ width: percent + "%" }} /></div>
                      <div className="goal-totals"><div><small>Saved so far</small><strong>{formatMoney(goal.savedPoisha)}</strong></div><div><small>Target</small><strong>{formatMoney(goal.targetPoisha)}</strong></div></div>
                      <div className="goal-card-footer">
                        <span>{remaining > 0 ? formatMoney(remaining) + " to go" : "Target reached"}</span>
                        <button className="button-secondary compact" onClick={() => setContributionGoal(goal)} type="button"><Plus size={14} />Add savings</button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )
          )}

          {activePage === "reports" && (
            <>
              <div className="period-toolbar">
                <label className="month-select"><CalendarDays size={16} /><input aria-label="Report month" type="month" value={reportMonth} onChange={(event) => setReportMonth(event.target.value)} /></label>
                <span className="period-note">Reports include recorded transactions only. Future projections are not included.</span>
              </div>
              <div className="metrics-grid report-metrics">
                <MetricCard label="Income" amount={formatMoney(reportIncome)} helper={monthLabel(reportMonth)} icon={ArrowDownLeft} tone="green" />
                <MetricCard label="Expenses" amount={formatMoney(reportExpenses)} helper={monthLabel(reportMonth)} icon={ArrowUpRight} tone="rose" />
                <MetricCard label="Net cash flow" amount={(reportIncome - reportExpenses < 0 ? "−" : "") + formatMoney(Math.abs(reportIncome - reportExpenses))} helper="Recorded income minus expenses" icon={Wallet} />
                <MetricCard label="Entries" amount={String(reportTransactions.length)} helper="In the selected month" icon={ReceiptText} />
              </div>
              <div className="report-grid">
                <section className="panel report-panel">
                  <div className="panel-heading"><div><p className="eyebrow">WHERE IT WENT</p><h2>Spending by category</h2></div></div>
                  {categorySpend.length === 0 ? (
                    <EmptyState icon={ChartPie} title="No expenses recorded" description="Add expenses to see how spending is distributed." />
                  ) : (
                    <div className="category-breakdown">
                      {categorySpend.map((item) => {
                        const percent = reportExpenses > 0 ? item.amountPoisha / reportExpenses * 100 : 0;
                        return (
                          <div className="category-breakdown-row" key={item.category}>
                            <div className="snapshot-top"><strong>{item.category}</strong><span>{formatMoney(item.amountPoisha)} <small>{percent.toFixed(1)}%</small></span></div>
                            <div className="progress-track"><span style={{ width: percent + "%" }} /></div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
                <section className="panel report-panel">
                  <div className="panel-heading"><div><p className="eyebrow">TRANSACTION MIX</p><h2>At a glance</h2></div></div>
                  <div className="report-stat"><span>Average expense</span><strong>{formatMoney(reportTransactions.filter((item) => item.direction === "expense").length ? Math.round(reportExpenses / reportTransactions.filter((item) => item.direction === "expense").length) : 0)}</strong></div>
                  <div className="report-stat"><span>Largest expense</span><strong>{formatMoney(Math.max(0, ...reportTransactions.filter((item) => item.direction === "expense").map((item) => item.amountPoisha)))}</strong></div>
                  <div className="report-stat"><span>Income entries</span><strong>{reportTransactions.filter((item) => item.direction === "income").length}</strong></div>
                  <div className="report-stat"><span>Expense entries</span><strong>{reportTransactions.filter((item) => item.direction === "expense").length}</strong></div>
                  <p className="report-footnote">These figures describe the records entered into TakaFlow, not verified bank balances.</p>
                </section>
              </div>
            </>
          )}

          {activePage === "settings" && (
            <div className="settings-layout">
              <section className="panel settings-panel">
                <div className="settings-section-heading"><span className="settings-icon"><ShieldCheck size={19} /></span><div><h2>Local privacy</h2><p>Your workspace is stored in this browser using IndexedDB.</p></div></div>
                <div className="settings-detail-row"><span>Storage</span><strong>{saveState === "error" ? "Needs attention" : "Browser database"}</strong></div>
                <div className="settings-detail-row"><span>Cloud sync</span><strong>Not connected</strong></div>
                <div className="settings-detail-row"><span>Bank and wallet links</span><strong>Not connected</strong></div>
                <div className="settings-detail-row"><span>Currency</span><strong>Bangladeshi taka (BDT)</strong></div>
                <p className="settings-note">Your data is not uploaded to a TakaFlow server. The existing transaction workspace remains BDT-based while the new currency-aware account ledger is stored separately during this migration stage. Clearing browser data, using another profile, or moving devices will not move either workspace with you. Keep a backup somewhere safe.</p>
              </section>

              <section className="panel settings-panel">
                <div className="settings-section-heading"><span className="settings-icon"><FileJson size={19} /></span><div><h2>Backup and restore</h2><p>Take your records with you, or restore them from a previous backup.</p></div></div>
                <div className="settings-action-row"><div><strong>Export transaction workspace</strong><small>JSON backup with legacy BDT transactions, budgets, and goals. Account-ledger backup is available separately in Accounts.</small></div><button className="button-secondary" onClick={exportJson} type="button"><Download size={15} />Export JSON</button></div>
                <div className="settings-action-row"><div><strong>Import a TakaFlow backup</strong><small>Restores the backup and replaces the current workspace.</small></div><button className="button-secondary" onClick={() => fileInputRef.current?.click()} type="button"><Upload size={15} />Choose file</button></div>
                <input ref={fileInputRef} className="visually-hidden" type="file" accept="application/json,.json" onChange={importJson} />
                <div className="settings-action-row"><div><strong>Export transactions as CSV</strong><small>Useful for spreadsheets and your own records.</small></div><button className="button-secondary" onClick={exportCsv} type="button"><Download size={15} />Export CSV</button></div>
              </section>

              <section className="panel settings-panel danger-zone">
                <div className="settings-section-heading"><span className="settings-icon danger"><Trash2 size={18} /></span><div><h2>Clear local workspace</h2><p>Remove every transaction, budget, and savings goal from this browser.</p></div></div>
                <div className="danger-action-row"><span>This action cannot be undone without a backup.</span><button className="button-danger" onClick={clearWorkspace} type="button"><Trash2 size={15} />Clear all data</button></div>
              </section>
            </div>
          )}
        </div>

        <footer className="app-footer"><span>TAKAFLOW <b>·</b> PRIVATE FINANCE WORKSPACE</span><span>{activePage === "accounts" ? "Multi-currency ledger · Local records · No bank connection" : "Legacy transaction workspace · BDT · No bank connection"}</span></footer>
      </main>

      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {navigation.slice(0, 4).map((item) => {
          const Icon = item.icon;
          return <button className={activePage === item.id ? "mobile-nav-item active" : "mobile-nav-item"} key={item.id} onClick={() => navigate(item.id)} type="button"><Icon size={18} /><span>{item.label === "Savings goals" ? "Goals" : item.label}</span></button>;
        })}
      </nav>

      {transactionModal && <TransactionModal initial={transactionModal === "new" ? undefined : transactionModal} onClose={() => setTransactionModal(null)} onSave={saveTransaction} />}
      {budgetModal && <BudgetModal initial={budgetModal === "new" ? undefined : budgetModal} month={budgetMonth} onClose={() => setBudgetModal(null)} onSave={saveBudget} />}
      {goalModal && <GoalModal initial={goalModal === "new" ? undefined : goalModal} onClose={() => setGoalModal(null)} onSave={saveGoal} />}
      {contributionGoal && <ContributionModal goal={contributionGoal} onClose={() => setContributionGoal(null)} onSave={addContribution} />}
    </div>
  );
}
