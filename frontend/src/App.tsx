import { useMemo, useState, type FormEvent } from "react";
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  CalendarDays,
  Check,
  ChevronDown,
  CircleHelp,
  CreditCard,
  LayoutDashboard,
  Menu,
  PieChart,
  Plus,
  ReceiptText,
  Search,
  Settings2,
  Sparkles,
  Target,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import AllocationCard from "./components/AllocationCard";
import CashFlowChart from "./components/CashFlowChart";
import TransactionsTable from "./components/TransactionsTable";
import { demoTransactions, type Transaction, type TransactionDirection } from "./data/demo";
import { formatMoney, parseMoneyToPoisha } from "./lib/money";

type PageId = "overview" | "transactions" | "budgets" | "goals" | "reports";
type Period = "Week" | "Month" | "Year";

const navItems: { id: PageId; label: string; icon: LucideIcon }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "transactions", label: "Transactions", icon: ReceiptText },
  { id: "budgets", label: "Budgets", icon: PieChart },
  { id: "goals", label: "Goals", icon: Target },
  { id: "reports", label: "Reports", icon: Activity },
];

const pageTitles: Record<PageId, string> = {
  overview: "Overview",
  transactions: "Transactions",
  budgets: "Budgets",
  goals: "Goals",
  reports: "Reports",
};

function MetricCard({
  label,
  amount,
  change,
  icon: Icon,
  tone = "default",
}: {
  label: string;
  amount: string;
  change: string;
  icon: LucideIcon;
  tone?: "default" | "lime" | "soft";
}) {
  return (
    <article className={"metric-card metric-" + tone}>
      <div className="metric-topline">
        <span>{label}</span>
        <span className="metric-icon"><Icon size={17} /></span>
      </div>
      <strong className="metric-amount">{amount}</strong>
      <div className="metric-change"><span className="change-dot" />{change}</div>
    </article>
  );
}

function AddTransactionModal({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (transaction: Omit<Transaction, "id" | "dateLabel">) => void;
}) {
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Food & dining");
  const [direction, setDirection] = useState<TransactionDirection>("expense");
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountPoisha = parseMoneyToPoisha(amount);
    if (!title.trim()) {
      setError("Give this transaction a name.");
      return;
    }
    if (amountPoisha === null) {
      setError("Enter an amount greater than zero, with up to two decimal places.");
      return;
    }
    onSave({ title: title.trim(), amountPoisha, category, direction });
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <section aria-labelledby="modal-title" aria-modal="true" className="transaction-modal" role="dialog">
        <div className="modal-heading">
          <div>
            <p className="eyebrow">QUICK ENTRY</p>
            <h2 id="modal-title">Add transaction</h2>
          </div>
          <button aria-label="Close dialog" className="icon-button" onClick={onClose} type="button"><X size={18} /></button>
        </div>
        <form onSubmit={submit}>
          <div className="direction-switch">
            <button className={direction === "expense" ? "direction-button selected" : "direction-button"} onClick={() => setDirection("expense")} type="button">
              <ArrowUpRight size={15} /> Expense
            </button>
            <button className={direction === "income" ? "direction-button selected income-selected" : "direction-button"} onClick={() => setDirection("income")} type="button">
              <ArrowDownLeft size={15} /> Income
            </button>
          </div>
          <label className="form-label">
            Description
            <input autoFocus onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Weekly groceries" value={title} />
          </label>
          <label className="form-label">
            Amount (BDT)
            <div className="amount-input-wrap"><span>৳</span><input inputMode="decimal" onChange={(event) => setAmount(event.target.value)} placeholder="0.00" value={amount} /></div>
          </label>
          <label className="form-label">
            Category
            <select onChange={(event) => setCategory(event.target.value)} value={category}>
              <option>Food & dining</option>
              <option>Food & groceries</option>
              <option>Transport</option>
              <option>Bills & utilities</option>
              <option>Shopping</option>
              <option>Health</option>
              <option>Income</option>
              <option>Other</option>
            </select>
          </label>
          {error && <p className="form-error">{error}</p>}
          <div className="modal-actions">
            <button className="ghost-button" onClick={onClose} type="button">Cancel</button>
            <button className="primary-button" type="submit"><Check size={16} /> Add to preview</button>
          </div>
        </form>
        <p className="modal-note">Preview only. This entry will be cleared when the page is refreshed.</p>
      </section>
    </div>
  );
}

function PlannedPage({ page }: { page: Exclude<PageId, "overview" | "transactions"> }) {
  const copy = {
    budgets: {
      icon: PieChart,
      title: "Give every taka a thoughtful limit.",
      body: "Budget categories, period limits, rollover rules, and overspending signals will live here.",
      next: "Budget engine is planned for the next build milestone.",
    },
    goals: {
      icon: Target,
      title: "Make long-term plans visible.",
      body: "Create savings goals, set target dates, track contributions, and compare projected progress.",
      next: "Goals and projection tools are planned for a later milestone.",
    },
    reports: {
      icon: Activity,
      title: "See the patterns behind your money.",
      body: "Explore category trends, monthly comparisons, cash-flow history, and forecast scenarios.",
      next: "Reports will use verified transaction data, not illustrative dashboard numbers.",
    },
  }[page];
  const Icon = copy.icon;
  return (
    <section className="planned-page panel">
      <span className="planned-icon"><Icon size={25} /></span>
      <p className="eyebrow">IN DEVELOPMENT</p>
      <h2>{copy.title}</h2>
      <p>{copy.body}</p>
      <div className="planned-next"><Sparkles size={15} />{copy.next}</div>
    </section>
  );
}

export default function App() {
  const [activePage, setActivePage] = useState<PageId>("overview");
  const [period, setPeriod] = useState<Period>("Month");
  const [transactions, setTransactions] = useState<Transaction[]>(demoTransactions);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notice, setNotice] = useState("");

  const filteredTransactions = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return transactions;
    return transactions.filter((transaction) =>
      [transaction.title, transaction.category, transaction.dateLabel].some((value) =>
        value.toLowerCase().includes(term),
      ),
    );
  }, [search, transactions]);

  function saveTransaction(transaction: Omit<Transaction, "id" | "dateLabel">) {
    setTransactions((current) => [
      { ...transaction, id: String(Date.now()), dateLabel: "Just now" },
      ...current,
    ]);
    setModalOpen(false);
    setNotice("Added to this temporary preview.");
    window.setTimeout(() => setNotice(""), 3200);
  }

  function navigate(page: PageId) {
    setActivePage(page);
    setMobileMenuOpen(false);
    setSearch("");
  }

  const today = new Intl.DateTimeFormat("en-BD", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());

  return (
    <div className="app-shell">
      <aside className={mobileMenuOpen ? "sidebar mobile-open" : "sidebar"}>
        <div className="brand-lockup">
          <span className="brand-mark">T</span>
          <span className="brand-name">taka<span>flow</span></span>
          <button className="icon-button sidebar-close" aria-label="Close menu" onClick={() => setMobileMenuOpen(false)} type="button"><X size={18} /></button>
        </div>
        <div className="workspace-label">WORKSPACE <span>PERSONAL</span></div>
        <nav className="side-nav" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button className={activePage === item.id ? "nav-item active" : "nav-item"} key={item.id} onClick={() => navigate(item.id)} type="button">
                <Icon size={18} strokeWidth={1.8} />
                <span>{item.label}</span>
                {item.id === "transactions" && <span className="nav-count">{transactions.length}</span>}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-spacer" />
        <div className="sidebar-tip">
          <span className="tip-icon"><ShieldIcon /></span>
          <strong>Your money. Your rules.</strong>
          <p>Designed around clarity, control, and privacy.</p>
        </div>
        <button className="nav-item settings-link" onClick={() => setNotice("Settings will be introduced with account and storage controls.")} type="button">
          <Settings2 size={18} /><span>Settings</span>
        </button>
        <div className="sidebar-profile">
          <span className="profile-avatar">S</span>
          <span><strong>Personal space</strong><small>Local preview</small></span>
          <ChevronDown size={15} />
        </div>
      </aside>

      {mobileMenuOpen && <button aria-label="Close navigation overlay" className="mobile-scrim" onClick={() => setMobileMenuOpen(false)} type="button" />}

      <main className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu-button" aria-label="Open menu" onClick={() => setMobileMenuOpen(true)} type="button"><Menu size={20} /></button>
            <div className="breadcrumb"><span>Workspace</span><b>/</b>{pageTitles[activePage]}</div>
          </div>
          <div className="topbar-actions">
            <span className="demo-badge"><i /> DEMO DATA</span>
            <button aria-label="Help" className="icon-button topbar-icon" onClick={() => setNotice("This is the first TakaFlow foundation preview.")} type="button"><CircleHelp size={18} /></button>
            <button aria-label="Notifications" className="icon-button topbar-icon" onClick={() => setNotice("Notifications are not connected yet.")} type="button"><Bell size={18} /></button>
            <span className="topbar-avatar">S</span>
          </div>
        </header>

        <div className="page-content">
          <div className="welcome-row">
            <div>
              <p className="welcome-date"><CalendarDays size={14} />{today}</p>
              <h1>{activePage === "overview" ? "Your money, in focus." : pageTitles[activePage] + "."}</h1>
              <p className="welcome-subtitle">
                {activePage === "overview" ? "A clearer picture of where you stand." : "A calmer way to stay on top of your finances."}
              </p>
            </div>
            <button className="primary-button desktop-add" onClick={() => setModalOpen(true)} type="button"><Plus size={17} /> Add transaction</button>
          </div>

          {notice && <div className="notice-banner" role="status"><Check size={15} />{notice}<button aria-label="Dismiss message" onClick={() => setNotice("")} type="button"><X size={14} /></button></div>}

          {activePage === "overview" && (
            <>
              <div className="metrics-grid">
                <MetricCard label="Total balance" amount="৳84,250.00" change="Across sample accounts" icon={Wallet} tone="lime" />
                <MetricCard label="Income this month" amount="৳52,000.00" change="Illustrative monthly income" icon={ArrowDownLeft} />
                <MetricCard label="Spent this month" amount="৳31,760.00" change="Illustrative monthly spending" icon={ArrowUpRight} />
                <MetricCard label="Safe to spend" amount="৳12,490.00" change="Placeholder, not calculated" icon={CreditCard} tone="soft" />
              </div>
              <div className="dashboard-grid">
                <CashFlowChart period={period} onPeriodChange={setPeriod} />
                <AllocationCard />
              </div>
              <div className="lower-grid">
                <TransactionsTable
                  onAdd={() => setModalOpen(true)}
                  onSearchChange={setSearch}
                  search={search}
                  transactions={transactions.slice(0, 5)}
                />
                <section className="panel insight-panel">
                  <div className="panel-heading">
                    <div><p className="eyebrow">A LITTLE CLARITY</p><h2>Money note</h2></div>
                    <span className="insight-spark"><Sparkles size={16} /></span>
                  </div>
                  <p className="insight-quote">A good plan gives every taka a place before it needs one.</p>
                  <div className="insight-divider" />
                  <div className="insight-row"><span>Allocation status</span><strong>Illustrative</strong></div>
                  <div className="insight-row"><span>Sync status</span><strong className="muted-strong">Not connected</strong></div>
                  <p className="insight-foot">TakaFlow is currently running on sample data. No real financial records are connected.</p>
                </section>
              </div>
              <div className="dashboard-disclaimer"><Sparkles size={14} /> Sample workspace · figures are illustrative and do not represent real balances.</div>
            </>
          )}

          {activePage === "transactions" && (
            <TransactionsTable
              onAdd={() => setModalOpen(true)}
              onSearchChange={setSearch}
              search={search}
              showSearch
              transactions={filteredTransactions}
            />
          )}

          {(activePage === "budgets" || activePage === "goals" || activePage === "reports") && (
            <PlannedPage page={activePage} />
          )}
        </div>

        <footer className="app-footer"><span>TAKAFLOW <b>·</b> FOUNDATION PREVIEW</span><span>Built for thoughtful money management</span></footer>
      </main>

      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {navItems.slice(0, 4).map((item) => {
          const Icon = item.icon;
          return (
            <button className={activePage === item.id ? "mobile-nav-item active" : "mobile-nav-item"} key={item.id} onClick={() => navigate(item.id)} type="button">
              <Icon size={19} /><span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {modalOpen && <AddTransactionModal onClose={() => setModalOpen(false)} onSave={saveTransaction} />}
    </div>
  );
}

function ShieldIcon() {
  return <CreditCard size={16} />;
}
