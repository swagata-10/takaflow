import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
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
  Landmark,
  LayoutDashboard,
  Menu,
  Plus,
  ReceiptText,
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
import LedgerTransactionsPage from "./components/LedgerTransactionsPage";
import LedgerPlanningPage from "./components/LedgerPlanningPage";
import PwaInstallPrompt from "./components/PwaInstallPrompt";
import {
  EMPTY_WORKSPACE,
  makeBackup,
  validateWorkspaceBackup,
  type Transaction,
  type WorkspaceData,
} from "./data/model";
import { formatMinorUnits, getCurrencyMetadata, type CurrencyCode } from "./lib/currency";
import { projectLedgerTransactions, type LedgerTransactionView } from "./data/ledgerTransactions";
import { validateLedgerWorkspace } from "./data/ledgerWorkspace";
import { formatMoney } from "./lib/money";
import { makeUnifiedBackup, validateUnifiedBackup } from "./data/unifiedBackup";
import { ledgerGoalBalance } from "./data/ledgerPlanning";
import type { LedgerWorkspaceData } from "./data/ledgerWorkspace";
import { loadLedgerWorkspace, loadWorkspace, saveUnifiedWorkspaces, saveWorkspace } from "./lib/storage";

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
  return items.reduce((total, item) => total + (item.direction === direction ? (item.functionalAmountMinor ?? item.amountPoisha) : 0), 0);
}

function transactionDisplayAmount(item: Transaction): string {
  if (item.amountMinor !== undefined && item.currencyCode) {
    return formatMinorUnits(item.amountMinor, item.currencyCode);
  }
  return formatMoney(item.amountPoisha);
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

function makeCashFlowOption(items: Transaction[], month: string, currencyCode: CurrencyCode): EChartsOption {
  const [year, monthNumber] = month.split("-").map(Number);
  const dayCount = new Date(year, monthNumber, 0).getDate();
  const days = Array.from({ length: dayCount }, (_, index) => String(index + 1));
  const income = Array(dayCount).fill(0) as number[];
  const expenses = Array(dayCount).fill(0) as number[];
  const factor = 10 ** getCurrencyMetadata(currencyCode).minorUnits;

  for (const item of items) {
    if (item.date.slice(0, 7) !== month) continue;
    const day = Number(item.date.slice(8, 10)) - 1;
    if (day < 0 || day >= dayCount) continue;
    const target = item.direction === "income" ? income : expenses;
    target[day] += (item.functionalAmountMinor ?? item.amountPoisha) / factor;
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
      valueFormatter: (value: unknown) => formatMinorUnits(Math.round(Number(value) * factor), currencyCode),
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

export default function App() {
  const [activePage, setActivePage] = useState<PageId>("overview");
  const [workspace, setWorkspace] = useState<WorkspaceData>(EMPTY_WORKSPACE);
  const [ledgerSnapshot, setLedgerSnapshot] = useState<LedgerWorkspaceData | null>(null);
  const ledgerSnapshotRef = useRef<LedgerWorkspaceData | null>(null);
  const workspaceRef = useRef<WorkspaceData>(EMPTY_WORKSPACE);
  const legacyWorkspaceRef = useRef<WorkspaceData>(EMPTY_WORKSPACE);
  const ledgerBackedRef = useRef(false);
  const ledgerMigrationRef = useRef(false);
  const [ledgerCurrencyCode, setLedgerCurrencyCode] = useState<CurrencyCode>("BDT");
  const [ready, setReady] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("loading");
  const [storageError, setStorageError] = useState("");
  const [notice, setNotice] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [reportMonth, setReportMonth] = useState(currentMonth());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const unifiedFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let mounted = true;
    Promise.all([loadWorkspace(), loadLedgerWorkspace()])
      .then(([legacyData, ledgerData]) => {
        if (!mounted) return;
        legacyWorkspaceRef.current = legacyData;
        let view = legacyData;
        if (ledgerData !== null) {
          const ledger = validateLedgerWorkspace(ledgerData);
          if (!ledger) {
            throw new Error("The saved currency ledger failed validation. Export or recover a valid ledger backup before continuing.");
          }
          ledgerBackedRef.current = true;
          ledgerMigrationRef.current = Boolean(ledger.migration);
          ledgerSnapshotRef.current = ledger;
          setLedgerSnapshot(ledger);
          setLedgerCurrencyCode(ledger.ledgerCurrencyCode);
          view = { ...legacyData, transactions: projectLedgerTransactions(ledger) };
        }
        workspaceRef.current = view;
        setWorkspace(view);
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

  const handleLedgerChange = useCallback((ledger: LedgerWorkspaceData) => {
    ledgerBackedRef.current = true;
    ledgerMigrationRef.current = Boolean(ledger.migration);
    ledgerSnapshotRef.current = ledger;
    setLedgerSnapshot(ledger);
    setLedgerCurrencyCode(ledger.ledgerCurrencyCode);
    const transactions = projectLedgerTransactions(ledger);
    const next = { ...workspaceRef.current, transactions };
    workspaceRef.current = next;
    setWorkspace(next);
  }, []);

  function navigate(page: PageId) {
    setActivePage(page);
    setMobileMenuOpen(false);
  }

  const monthTransactions = useMemo(
    () => workspace.transactions.filter((item) => item.date.slice(0, 7) === currentMonth()),
    [workspace.transactions],
  );
  const monthIncome = useMemo(() => totalFor(monthTransactions, "income"), [monthTransactions]);
  const monthExpenses = useMemo(() => totalFor(monthTransactions, "expense"), [monthTransactions]);
  const monthNet = monthIncome - monthExpenses;
  const chartOption = useMemo(
    () => makeCashFlowOption(workspace.transactions, currentMonth(), ledgerCurrencyCode),
    [workspace.transactions, ledgerCurrencyCode],
  );

  const budgetRows = useMemo(() => {
    if (!ledgerSnapshot) return [];
    const transactions = projectLedgerTransactions(ledgerSnapshot);
    return ledgerSnapshot.budgets
      .filter((budget) => budget.month === currentMonth())
      .map((budget) => {
        const spent = transactions
          .filter((item) => item.direction === "expense" && item.category === budget.category && item.date.slice(0, 7) === budget.month)
          .reduce((sum, item) => sum + item.functionalAmountMinor, 0);
        return { ...budget, limitPoisha: budget.limitMinor, spent, remaining: budget.limitMinor - spent };
      })
      .sort((a, b) => b.spent / b.limitMinor - a.spent / a.limitMinor);
  }, [ledgerSnapshot]);

  const goalRows = useMemo(() => {
    if (!ledgerSnapshot) return [];
    return ledgerSnapshot.goals.map((goal) => ({
      ...goal,
      balanceMinor: ledgerGoalBalance(ledgerSnapshot, goal),
    }));
  }, [ledgerSnapshot]);

    const reportTransactions = useMemo(
    () => workspace.transactions.filter((item) => item.date.slice(0, 7) === reportMonth),
    [workspace.transactions, reportMonth],
  );
  const reportIncome = totalFor(reportTransactions, "income");
  const reportExpenses = totalFor(reportTransactions, "expense");
  const categorySpend = sumByCategory(reportTransactions);
  const recentTransactions = [...workspace.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);

  async function exportUnifiedJson() {
    try {
      const backup = makeUnifiedBackup(legacyWorkspaceRef.current, ledgerSnapshotRef.current);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "takaflow-full-backup-" + todayISO() + ".json";
      anchor.click();
      URL.revokeObjectURL(url);
      notify("Full TakaFlow backup exported.");
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : "The full backup could not be exported.");
    }
  }

  async function importUnifiedJson(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 30 * 1024 * 1024) {
        notify("The full backup is larger than the 30 MB import limit.");
        return;
      }
      const parsed: unknown = JSON.parse(await file.text());
      const restored = validateUnifiedBackup(parsed);
      if (!restored) {
        notify("This is not a valid TakaFlow schema-v3 full backup. No data was changed.");
        return;
      }
      if (!window.confirm("Restore both TakaFlow workspaces from this full backup? Both the legacy workspace and the financial ledger will be replaced together. This cannot be undone without another backup.")) return;

      setSaveState("saving");
      await saveUnifiedWorkspaces(restored.legacyWorkspace, restored.ledgerWorkspace);
      legacyWorkspaceRef.current = restored.legacyWorkspace;
      ledgerSnapshotRef.current = restored.ledgerWorkspace;
      setLedgerSnapshot(restored.ledgerWorkspace);
      ledgerBackedRef.current = restored.ledgerWorkspace !== null;
      ledgerMigrationRef.current = Boolean(restored.ledgerWorkspace?.migration);
      const currencyCode = restored.ledgerWorkspace?.ledgerCurrencyCode ?? "BDT";
      setLedgerCurrencyCode(currencyCode);
      const transactions = restored.ledgerWorkspace
        ? projectLedgerTransactions(restored.ledgerWorkspace)
        : restored.legacyWorkspace.transactions;
      const view = { ...restored.legacyWorkspace, transactions };
      workspaceRef.current = view;
      setWorkspace(view);
      setSaveState("saved");
      setStorageError("");
      notify("Full TakaFlow workspace restored atomically.");
    } catch (reason) {
      setSaveState("error");
      notify(reason instanceof Error ? reason.message : "The full backup could not be restored.");
    } finally {
      event.target.value = "";
    }
  }

  function exportJson() {
    const backup = makeBackup(legacyWorkspaceRef.current);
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
      ["Date", "Description", "Type", "Category", "Account", "Amount", "Currency", "Functional amount", "Functional currency", "Note"],
      ...[...workspaceRef.current.transactions]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((item) => [
          item.date,
          item.title,
          item.direction,
          item.category,
          item.accountName ?? item.paymentMethod,
          ((item.amountMinor ?? item.amountPoisha) / (10 ** getCurrencyMetadata(item.currencyCode ?? "BDT").minorUnits)).toFixed(getCurrencyMetadata(item.currencyCode ?? "BDT").minorUnits),
          item.currencyCode ?? "BDT",
          ((item.functionalAmountMinor ?? item.amountPoisha) / (10 ** getCurrencyMetadata(item.functionalCurrencyCode ?? "BDT").minorUnits)).toFixed(getCurrencyMetadata(item.functionalCurrencyCode ?? "BDT").minorUnits),
          item.functionalCurrencyCode ?? "BDT",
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
      if (!window.confirm("Restore this legacy BDT workspace backup? It replaces the legacy transactions, budgets and goals. Your separate v2 account ledger will remain untouched.")) return;
      legacyWorkspaceRef.current = restored;
      const view = ledgerBackedRef.current
        ? { ...restored, transactions: workspaceRef.current.transactions }
        : restored;
      workspaceRef.current = view;
      setWorkspace(view);
      setSaveState("saving");
      await saveWorkspace(restored);
      setSaveState("saved");
      notify("Legacy BDT workspace restored. The separate account ledger was not changed.");
    } catch {
      notify("The selected file could not be read as a valid JSON backup.");
    } finally {
      event.target.value = "";
    }
  }

  async function clearWorkspace() {
    if (!window.confirm("Permanently clear the legacy BDT transactions, budgets and goals? The v2 Accounts and ledger records will remain untouched. Export both backups before proceeding.")) return;
    const cleared: WorkspaceData = {
      schemaVersion: 1,
      transactions: [],
      budgets: [],
      goals: [],
    };
    legacyWorkspaceRef.current = cleared;
    const view = ledgerBackedRef.current
      ? { ...cleared, transactions: workspaceRef.current.transactions }
      : cleared;
    workspaceRef.current = view;
    setWorkspace(view);
    setSaveState("saving");
    try {
      await saveWorkspace(cleared);
      setSaveState("saved");
      notify("Legacy BDT workspace cleared. The account ledger was preserved.");
    } catch (error) {
      setSaveState("error");
      setStorageError(error instanceof Error ? error.message : "Could not clear the legacy workspace.");
    }
  }

  const dateToday = new Intl.DateTimeFormat("en-BD", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  const pageMeta: Record<PageId, { eyebrow: string; title: string; description: string }> = {
    overview: { eyebrow: "YOUR FINANCES", title: "Your money, in focus.", description: "A clear view of what came in, what went out, and what matters next." },
    transactions: { eyebrow: "MONEY MOVEMENT", title: "Transactions", description: "Every movement, recorded against an account and currency-aware journal." },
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
          <PwaInstallPrompt />

          <div className="date-line"><CalendarDays size={14} />{dateToday}</div>
          <PageHeading
            eyebrow={pageMeta[activePage].eyebrow}
            title={pageMeta[activePage].title}
            description={pageMeta[activePage].description}
            action={activePage === "overview" ? (
              <button className="button-primary" onClick={() => {
                navigate("transactions");
              }} type="button">
                <Plus size={17} />Add transaction
              </button>
            ) : undefined}
          />

          {activePage === "overview" && (
            <>
              <div className="metrics-grid">
                <MetricCard label="Income this month" amount={formatMinorUnits(monthIncome, ledgerCurrencyCode)} helper={monthLabel(currentMonth())} icon={ArrowDownLeft} tone="green" />
                <MetricCard label="Spending this month" amount={formatMinorUnits(monthExpenses, ledgerCurrencyCode)} helper={monthLabel(currentMonth())} icon={ArrowUpRight} tone="rose" />
                <MetricCard label="Net cash flow" amount={(monthNet < 0 ? "−" : "") + formatMinorUnits(Math.abs(monthNet), ledgerCurrencyCode)} helper="Income minus recorded spending" icon={Wallet} tone="neutral" />
                <MetricCard label="Transactions recorded" amount={String(workspace.transactions.length)} helper="Across all recorded dates" icon={ReceiptText} tone="neutral" />
              </div>

              {workspace.transactions.length === 0 && (
                <section className="welcome-card">
                  <div className="welcome-copy">
                    <span className="welcome-symbol"><Banknote size={21} /></span>
                    <p className="eyebrow">A FRESH START</p>
                    <h2>Give your money a clear starting point.</h2>
                    <p>Add your first income or expense. Your dashboard, budgets, and reports will grow from the records you enter.</p>
                    <button className="button-primary" onClick={() => navigate("transactions")} type="button"><Plus size={16} />Record your first transaction</button>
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
                    <EmptyState icon={ChartPie} title="No budgets set" description="Create a monthly limit against posted spending in your ledger currency." action={<button className="button-secondary compact" onClick={() => navigate("budgets")} type="button"><Plus size={14} />Set a budget</button>} />
                  ) : (
                    <div className="snapshot-list">
                      {budgetRows.slice(0, 4).map((row) => {
                        const percent = Math.min(100, Math.round(row.spent / row.limitPoisha * 100));
                        return (
                          <div className="snapshot-item" key={row.id}>
                            <div className="snapshot-top"><strong>{row.category}</strong><span>{formatMinorUnits(row.spent, ledgerCurrencyCode)} <small>/ {formatMinorUnits(row.limitPoisha, ledgerCurrencyCode)}</small></span></div>
                            <div className="progress-track"><span className={row.spent > row.limitPoisha ? "over" : ""} style={{ width: percent + "%" }} /></div>
                            <small className="snapshot-caption">{row.remaining >= 0 ? formatMinorUnits(row.remaining, ledgerCurrencyCode) + " left" : formatMinorUnits(Math.abs(row.remaining), ledgerCurrencyCode) + " over budget"}</small>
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
                          <strong className={"recent-amount " + item.direction}>{item.direction === "income" ? "+" : "−"}{transactionDisplayAmount(item)}</strong>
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
                  {goalRows.length === 0 ? (
                    <EmptyState icon={Target} title="Nothing set aside yet" description="Create a goal with its own currency-denominated reserve and journal-backed transfers." action={<button className="button-secondary compact" onClick={() => navigate("goals")} type="button"><Plus size={14} />Create a goal</button>} />
                  ) : (
                    <div className="goal-mini-list">
                      {goalRows.slice(0, 3).map((goal) => {
                        const percent = Math.min(100, Math.round(goal.balanceMinor / goal.targetMinor * 100));
                        return (
                          <div className="goal-mini" key={goal.id}>
                            <div className="snapshot-top"><strong>{goal.title}</strong><span>{percent}%</span></div>
                            <div className="progress-track"><span style={{ width: percent + "%" }} /></div>
                            <small>{formatMinorUnits(goal.balanceMinor, goal.currencyCode)} saved of {formatMinorUnits(goal.targetMinor, goal.currencyCode)}</small>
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
            <LedgerTransactionsPage
              legacyWorkspace={legacyWorkspaceRef.current}
              onOpenAccounts={() => navigate("accounts")}
              onNotice={notify}
              onLedgerChange={handleLedgerChange}
            />
          )}

          {activePage === "accounts" && <AccountsPage legacyWorkspace={legacyWorkspaceRef.current} onNotice={notify} onLedgerChange={handleLedgerChange} />}

          {activePage === "budgets" && (
            <LedgerPlanningPage
              mode="budgets"
              legacyWorkspace={legacyWorkspaceRef.current}
              onOpenAccounts={() => navigate("accounts")}
              onNotice={notify}
              onLedgerChange={handleLedgerChange}
            />
          )}

          {activePage === "goals" && (
            <LedgerPlanningPage
              mode="goals"
              legacyWorkspace={legacyWorkspaceRef.current}
              onOpenAccounts={() => navigate("accounts")}
              onNotice={notify}
              onLedgerChange={handleLedgerChange}
            />
          )}

          {activePage === "reports" && (
            <>
              <div className="period-toolbar">
                <label className="month-select"><CalendarDays size={16} /><input aria-label="Report month" type="month" value={reportMonth} onChange={(event) => setReportMonth(event.target.value)} /></label>
                <span className="period-note">Reports use posted ledger transactions and the workspace functional currency ({ledgerCurrencyCode}). Future projections are not included.</span>
              </div>
              <div className="metrics-grid report-metrics">
                <MetricCard label="Income" amount={formatMinorUnits(reportIncome, ledgerCurrencyCode)} helper={monthLabel(reportMonth)} icon={ArrowDownLeft} tone="green" />
                <MetricCard label="Expenses" amount={formatMinorUnits(reportExpenses, ledgerCurrencyCode)} helper={monthLabel(reportMonth)} icon={ArrowUpRight} tone="rose" />
                <MetricCard label="Net cash flow" amount={(reportIncome - reportExpenses < 0 ? "−" : "") + formatMinorUnits(Math.abs(reportIncome - reportExpenses), ledgerCurrencyCode)} helper="Recorded income minus expenses" icon={Wallet} />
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
                            <div className="snapshot-top"><strong>{item.category}</strong><span>{formatMinorUnits(item.amountPoisha, ledgerCurrencyCode)} <small>{percent.toFixed(1)}%</small></span></div>
                            <div className="progress-track"><span style={{ width: percent + "%" }} /></div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
                <section className="panel report-panel">
                  <div className="panel-heading"><div><p className="eyebrow">TRANSACTION MIX</p><h2>At a glance</h2></div></div>
                  <div className="report-stat"><span>Average expense</span><strong>{formatMinorUnits(reportTransactions.filter((item) => item.direction === "expense").length ? Math.round(reportExpenses / reportTransactions.filter((item) => item.direction === "expense").length) : 0, ledgerCurrencyCode)}</strong></div>
                  <div className="report-stat"><span>Largest expense</span><strong>{formatMinorUnits(Math.max(0, ...reportTransactions.filter((item) => item.direction === "expense").map((item) => item.functionalAmountMinor ?? item.amountPoisha)), ledgerCurrencyCode)}</strong></div>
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
                <div className="settings-detail-row"><span>Ledger currency</span><strong>{ledgerCurrencyCode}</strong></div>
                <p className="settings-note">Your data stays in this browser. Transactions, accounts, budgets and savings goals now use the currency-aware financial ledger. One schema-v3 backup includes both the original compatibility workspace and the complete ledger. Your records remain in this browser unless you explicitly export them.</p>
              </section>

              <section className="panel settings-panel">
                <div className="settings-section-heading"><span className="settings-icon"><FileJson size={19} /></span><div><h2>Backup and restore</h2><p>One portable file for the complete financial workspace.</p></div></div>
                <div className="settings-action-row"><div><strong>Export full workspace · Schema v3</strong><small>Includes transactions, accounts, budgets, goals, exchange rates and reconciliation history.</small></div><button className="button-primary" onClick={() => void exportUnifiedJson()} type="button"><Download size={15} />Full backup</button></div>
                <div className="settings-action-row"><div><strong>Restore full workspace · Schema v3</strong><small>Validates both data stores and restores them in one atomic IndexedDB transaction.</small></div><button className="button-primary" onClick={() => unifiedFileInputRef.current?.click()} type="button"><Upload size={15} />Restore full backup</button></div>
                <input ref={unifiedFileInputRef} className="visually-hidden" type="file" accept="application/json,.json" onChange={(event) => void importUnifiedJson(event)} />
                <div className="settings-action-row"><div><strong>Export legacy BDT workspace · Compatibility</strong><small>Use only when sharing or restoring an older schema-v1 backup.</small></div><button className="button-secondary" onClick={exportJson} type="button"><Download size={15} />Export JSON</button></div>
                <div className="settings-action-row"><div><strong>Import a legacy BDT backup</strong><small>Restores only the original BDT transaction, budget and goal workspace. It does not replace the account ledger.</small></div><button className="button-secondary" onClick={() => fileInputRef.current?.click()} type="button"><Upload size={15} />Choose file</button></div>
                <input ref={fileInputRef} className="visually-hidden" type="file" accept="application/json,.json" onChange={importJson} />
                <div className="settings-action-row"><div><strong>Export transactions as CSV</strong><small>Useful for spreadsheets and your own records.</small></div><button className="button-secondary" onClick={exportCsv} type="button"><Download size={15} />Export CSV</button></div>
              </section>

              <section className="panel settings-panel danger-zone">
                <div className="settings-section-heading"><span className="settings-icon danger"><Trash2 size={18} /></span><div><h2>Clear legacy compatibility workspace</h2><p>Remove the old v1 BDT compatibility copy. The v2 financial ledger is preserved.</p></div></div>
                <div className="danger-action-row"><span>This action cannot be undone without a backup.</span><button className="button-danger" onClick={clearWorkspace} type="button"><Trash2 size={15} />Clear legacy copy</button></div>
              </section>
            </div>
          )}
        </div>

        <footer className="app-footer"><span>TAKAFLOW <b>·</b> PRIVATE FINANCE WORKSPACE</span><span>{activePage === "accounts" || activePage === "transactions" ? "Multi-currency ledger · Local records · No bank connection" : "Local records · " + ledgerCurrencyCode + " ledger · No bank connection"}</span></footer>
      </main>

      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {navigation.slice(0, 4).map((item) => {
          const Icon = item.icon;
          return <button className={activePage === item.id ? "mobile-nav-item active" : "mobile-nav-item"} key={item.id} onClick={() => navigate(item.id)} type="button"><Icon size={18} /><span>{item.label === "Savings goals" ? "Goals" : item.label}</span></button>;
        })}
      </nav>

    </div>
  );
}
