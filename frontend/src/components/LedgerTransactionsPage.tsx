import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CircleAlert,
  Download,
  FileJson,
  Filter,
  Plus,
  Search,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import {
  formatMinorUnits,
  getCurrencyMetadata,
  parseAmountToMinorUnits,
  type CurrencyCode,
} from "../lib/currency";
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type Direction,
  type WorkspaceData,
} from "../data/model";
import type { LedgerAccount, ExchangeRateQuote } from "../data/ledger";
import {
  createLedgerTransaction,
  projectLedgerTransactions,
  reverseLedgerTransaction,
  type LedgerTransactionView,
} from "../data/ledgerTransactions";
import {
  createEmptyLedgerWorkspace,
  importLegacyWorkspaceIntoLedger,
  parseRateToRational,
  validateLedgerBackup,
  validateLedgerWorkspace,
  makeLedgerBackup,
  type LedgerWorkspaceData,
} from "../data/ledgerWorkspace";
import { loadLedgerWorkspace, saveLedgerWorkspace } from "../lib/storage";

type Props = {
  legacyWorkspace: WorkspaceData;
  onOpenAccounts: () => void;
  onNotice: (message: string) => void;
  onLedgerChange: (transactions: LedgerTransactionView[], currencyCode: CurrencyCode, legacyImported: boolean) => void;
};

function todayISO(): string {
  const date = new Date();
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function newId(prefix: string): string {
  const id = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  return prefix + "-" + id;
}

function minorToInput(amountMinor: number, currencyCode: string): string {
  const precision = getCurrencyMetadata(currencyCode).minorUnits;
  const factor = 10n ** BigInt(precision);
  const absolute = BigInt(Math.abs(amountMinor));
  const whole = absolute / factor;
  const fraction = absolute % factor;
  return (amountMinor < 0 ? "-" : "") + whole.toString() +
    (precision === 0 ? "" : "." + fraction.toString().padStart(precision, "0"));
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="ledger-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export default function LedgerTransactionsPage({
  legacyWorkspace,
  onOpenAccounts,
  onNotice,
  onLedgerChange,
}: Props) {
  const [workspace, setWorkspace] = useState<LedgerWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(false);
  const [editing, setEditing] = useState<LedgerTransactionView | null>(null);
  const [direction, setDirection] = useState<Direction>("expense");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [date, setDate] = useState(todayISO());
  const [rateInput, setRateInput] = useState("");
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | Direction>("all");
  const backupInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let mounted = true;
    loadLedgerWorkspace()
      .then((value) => {
        if (!mounted) return;
        const initial = value === null
          ? createEmptyLedgerWorkspace("BDT")
          : validateLedgerWorkspace(value);
        if (!initial) throw new Error("The saved ledger is invalid. It has not been overwritten.");
        setWorkspace(initial);
        if (value !== null) {
          onLedgerChange(projectLedgerTransactions(initial), initial.ledgerCurrencyCode, Boolean(initial.migration));
        }
      })
      .catch((reason: unknown) => {
        if (mounted) setError(reason instanceof Error ? reason.message : "Could not open the transaction ledger.");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => { mounted = false; };
  }, [onLedgerChange]);

  async function persist(next: LedgerWorkspaceData, message: string): Promise<boolean> {
    const validated = validateLedgerWorkspace(next);
    if (!validated) {
      setError("The transaction failed ledger validation and was not saved.");
      return false;
    }
    setBusy(true);
    setError("");
    try {
      await saveLedgerWorkspace(validated);
      setWorkspace(validated);
      onLedgerChange(projectLedgerTransactions(validated), validated.ledgerCurrencyCode, Boolean(validated.migration));
      onNotice(message);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The transaction could not be saved.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const userAccounts = useMemo(
    () => (workspace?.accounts ?? []).filter((account) =>
      ["asset", "liability"].includes(account.accountType) &&
      account.active &&
      !account.id.startsWith("system-") &&
      !account.id.startsWith("legacy-"),
    ),
    [workspace],
  );

  const selectedAccount = userAccounts.find((account) => account.id === accountId);
  const categories = direction === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  const transactions = useMemo(
    () => workspace ? projectLedgerTransactions(workspace) : [],
    [workspace],
  );
  const filteredTransactions = useMemo(() => {
    const term = search.trim().toLowerCase();
    return transactions.filter((item) =>
      (filter === "all" || item.direction === filter) &&
      (!term || [item.title, item.category, item.accountName, item.note].some((value) => value.toLowerCase().includes(term))),
    );
  }, [transactions, search, filter]);

  const totals = useMemo(() => {
    return transactions.reduce((result, item) => {
      if (item.direction === "income") result.income += item.functionalAmountMinor;
      else result.expenses += item.functionalAmountMinor;
      return result;
    }, { income: 0, expenses: 0 });
  }, [transactions]);

  function openNewTransaction() {
    setEditing(null);
    setDirection("expense");
    setTitle("");
    setCategory(EXPENSE_CATEGORIES[0]);
    setAmount("");
    setAccountId(userAccounts[0]?.id ?? "");
    setDate(todayISO());
    setRateInput("");
    setNote("");
    setFormError("");
    setDialog(true);
  }

  function openEditTransaction(item: LedgerTransactionView) {
    setEditing(item);
    setDirection(item.direction);
    setTitle(item.title);
    setCategory(item.category);
    setAmount(minorToInput(item.amountMinor, item.currencyCode));
    const existingAccount = userAccounts.find((account) => account.id === item.accountId);
    if (!existingAccount) {
      setError("This imported or archived transaction has no active account to edit. Reverse it and enter a new transaction against a real account.");
      return;
    }
    setAccountId(existingAccount.id);
    setDate(item.date);
    setNote(item.note);
    const entry = workspace?.entries.find((record) => record.id === item.ledgerEntryId);
    const quote = entry?.exchangeRateQuoteIds?.map((id) => workspace?.exchangeRates.find((rate) => rate.id === id)).find(Boolean) as ExchangeRateQuote | undefined;
    setRateInput(quote ? (quote.rateNumerator / quote.rateDenominator).toFixed(6).replace(/0+$/, "").replace(/\.$/, "") : "");
    setFormError("");
    setDialog(true);
  }

  async function submitTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace || !selectedAccount) {
      setFormError("Create or choose an active cash, bank, wallet or liability account first.");
      return;
    }
    if (!title.trim()) {
      setFormError("Add a short description.");
      return;
    }
    const amountMinor = parseAmountToMinorUnits(amount, selectedAccount.currencyCode);
    if (amountMinor === null) {
      setFormError("Enter a positive amount using the selected currency's decimal precision.");
      return;
    }

    let exchangeRate: ExchangeRateQuote | undefined;
    if (selectedAccount.currencyCode !== workspace.ledgerCurrencyCode) {
      const rational = parseRateToRational(rateInput);
      if (!rational) {
        setFormError("Enter a positive exchange rate with up to six decimal places.");
        return;
      }
      exchangeRate = {
        id: newId("rate"),
        baseCurrencyCode: selectedAccount.currencyCode,
        quoteCurrencyCode: workspace.ledgerCurrencyCode,
        rateNumerator: rational.numerator,
        rateDenominator: rational.denominator,
        effectiveAt: date,
        source: "manual-transaction",
      };
    }

    try {
      let base = workspace;
      if (editing) {
        base = reverseLedgerTransaction(
          base,
          editing.id,
          "Edited transaction",
          todayISO(),
          newId("reversal"),
        );
      }
      const next = createLedgerTransaction(base, {
        id: editing?.id ?? newId("transaction"),
        entryId: editing ? newId("transaction-revision") : undefined,
        title: title.trim(),
        category,
        date,
        direction,
        amountMinor,
        currencyCode: selectedAccount.currencyCode,
        accountId: selectedAccount.id,
        note: note.trim(),
        exchangeRate,
      });
      if (await persist(next, editing ? "Transaction corrected. The previous journal entry remains in the audit history." : "Transaction posted to the ledger.")) {
        setDialog(false);
      }
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : "The transaction could not be posted.");
    }
  }

  async function deleteTransaction(item: LedgerTransactionView) {
    if (!workspace) return;
    if (!window.confirm("Reverse “" + item.title + "”? Its original journal entry will remain in the ledger history.")) return;
    try {
      const next = reverseLedgerTransaction(
        workspace,
        item.id,
        "Deleted from transaction activity",
        todayISO(),
        newId("reversal"),
      );
      await persist(next, "Transaction reversed. Its history was retained.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The transaction could not be reversed.");
    }
  }

  async function importLegacyRecords() {
    if (!workspace) return;
    if (workspace.ledgerCurrencyCode !== "BDT") {
      setError("The previous workspace is BDT-only. Import is available only when the new ledger uses BDT as its functional currency.");
      return;
    }
    if (workspace.migration) {
      setError("The previous workspace has already been imported.");
      return;
    }
    if (!window.confirm(
      "Copy the existing BDT transactions, budgets and savings goals into this ledger? Your original workspace and its backup will remain unchanged. The imported historical balance will be marked unreconciled.",
    )) return;
    try {
      const next = importLegacyWorkspaceIntoLedger(workspace, legacyWorkspace);
      await persist(next, "Existing records copied into the financial ledger. The original workspace remains intact.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The previous workspace could not be imported.");
    }
  }

  function exportLedger() {
    if (!workspace) return;
    try {
      const backup = makeLedgerBackup(workspace);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "takaflow-ledger-" + todayISO() + ".json";
      anchor.click();
      URL.revokeObjectURL(url);
      onNotice("Financial ledger backup exported.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The ledger backup could not be exported.");
    }
  }

  async function restoreLedger(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !workspace) return;
    try {
      if (file.size > 20 * 1024 * 1024) {
        setError("The selected backup is larger than 20 MB.");
        return;
      }
      const parsed: unknown = JSON.parse(await file.text());
      const restored = validateLedgerBackup(parsed);
      if (!restored) {
        setError("This is not a valid TakaFlow ledger backup.");
        return;
      }
      if (!window.confirm("Restore this ledger backup? It replaces only the v2 ledger. Your original v1 workspace remains separate.")) return;
      await persist(restored, "Ledger restored from backup.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The selected file could not be restored.");
    } finally {
      event.target.value = "";
    }
  }

  if (loading || !workspace) {
    return (
      <section className="panel accounts-loading">
        <span className="accounts-spinner" />
        <strong>{loading ? "Opening your transaction ledger…" : "Transaction ledger unavailable"}</strong>
        {error && <p role="alert">{error}</p>}
      </section>
    );
  }

  const canImportLegacy = !workspace.migration &&
    legacyWorkspace.transactions.length + legacyWorkspace.budgets.length + legacyWorkspace.goals.length > 0;
  const visibleCurrencyTotals = formatMinorUnits(totals.income - totals.expenses, workspace.ledgerCurrencyCode);

  return (
    <div className="ledger-transactions-page">
      {error && <div className="storage-warning" role="alert"><CircleAlert size={17} /><span>{error}</span></div>}

      {canImportLegacy && (
        <section className="legacy-import-banner">
          <span className="legacy-import-icon"><Download size={18} /></span>
          <div className="legacy-import-copy">
            <strong>Bring your existing records into the financial ledger</strong>
            <p>{legacyWorkspace.transactions.length} BDT transactions, {legacyWorkspace.budgets.length} budgets and {legacyWorkspace.goals.length} goals can be copied. Your original transaction workspace will remain untouched.</p>
          </div>
          <button className="button-secondary" disabled={busy || workspace.ledgerCurrencyCode !== "BDT"} onClick={() => void importLegacyRecords()} type="button">Import existing records</button>
        </section>
      )}

      {workspace.migration && (
        <div className="legacy-reconciliation-notice">
          <CircleAlert size={17} />
          <span><strong>Legacy history retained.</strong> Imported activity is shown with the original transaction metadata. Its historical net balance is not a verified current account balance.</span>
        </div>
      )}

      <section className="ledger-transactions-summary">
        <article className="ledger-summary-card">
          <span>Income · {workspace.ledgerCurrencyCode}</span>
          <strong>{formatMinorUnits(totals.income, workspace.ledgerCurrencyCode)}</strong>
        </article>
        <article className="ledger-summary-card">
          <span>Expenses · {workspace.ledgerCurrencyCode}</span>
          <strong>{formatMinorUnits(totals.expenses, workspace.ledgerCurrencyCode)}</strong>
        </article>
        <article className="ledger-summary-card">
          <span>Net cash flow</span>
          <strong>{visibleCurrencyTotals}</strong>
        </article>
      </section>

      <section className="panel data-panel ledger-transactions-panel">
        <div className="ledger-transactions-toolbar">
          <div>
            <p className="eyebrow">JOURNAL-BACKED ACTIVITY</p>
            <h2>Transactions <span>{transactions.length}</span></h2>
          </div>
          <div className="ledger-transactions-actions">
            <button className="button-secondary" disabled={busy} onClick={exportLedger} type="button"><Download size={15} />Backup ledger</button>
            <button className="button-secondary" disabled={busy} onClick={() => backupInputRef.current?.click()} type="button"><Upload size={15} />Restore</button>
            <input ref={backupInputRef} className="visually-hidden" type="file" accept="application/json,.json" onChange={(event) => void restoreLedger(event)} />
            <button className="button-primary" disabled={busy || userAccounts.length === 0} onClick={openNewTransaction} type="button"><Plus size={16} />Add transaction</button>
          </div>
        </div>

        {userAccounts.length === 0 && (
          <div className="ledger-transactions-empty">
            <span><ShieldCheck size={23} /></span>
            <strong>Create a cash, bank, wallet or liability account first.</strong>
            <p>Transactions are posted against real accounts. TakaFlow will not invent a payment account from a text label.</p>
            <button className="button-primary" onClick={onOpenAccounts} type="button"><Plus size={15} />Open Accounts</button>
          </div>
        )}

        <div className="table-toolbar">
          <label className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search description, category, account..." /></label>
          <label className="filter-field"><Filter size={15} /><select value={filter} onChange={(event) => setFilter(event.target.value as "all" | Direction)}><option value="all">All entries</option><option value="income">Income</option><option value="expense">Expenses</option></select></label>
          <span className="result-count">{filteredTransactions.length} records</span>
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="empty-state">
            <span className="empty-icon"><FileJson size={22} /></span>
            <strong>{transactions.length === 0 ? "Your ledger is ready for its first transaction." : "No matching transactions."}</strong>
            <p>{transactions.length === 0 ? "Choose an account and record income or spending. Every entry will update the account balance and financial reports." : "Try another search term or filter."}</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table ledger-transactions-table">
              <thead><tr><th>TRANSACTION</th><th>ACCOUNT</th><th>DATE</th><th className="right-align">AMOUNT</th><th /></tr></thead>
              <tbody>
                {filteredTransactions.map((item) => (
                  <tr key={item.ledgerEntryId}>
                    <td>
                      <div className="transaction-cell">
                        <span className={"transaction-symbol " + item.direction}>{item.direction === "income" ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}</span>
                        <span><strong>{item.title}</strong><small>{item.category}{item.note ? " · " + item.note : ""}</small></span>
                      </div>
                    </td>
                    <td className="muted-cell">{item.accountName}</td>
                    <td className="muted-cell">{item.date}</td>
                    <td className={"amount-cell " + item.direction}>
                      {item.direction === "income" ? "+" : "−"}{formatMinorUnits(item.amountMinor, item.currencyCode)}
                      {item.currencyCode !== item.functionalCurrencyCode && <small className="functional-value">{formatMinorUnits(item.functionalAmountMinor, item.functionalCurrencyCode)} functional</small>}
                    </td>
                    <td>
                      <div className="row-actions">
                        <button className="icon-button" disabled={!userAccounts.some((account) => account.id === item.accountId)} title={!userAccounts.some((account) => account.id === item.accountId) ? "Imported or archived entries are read-only. Reverse and re-enter against an active account." : "Edit transaction"} onClick={() => openEditTransaction(item)} type="button" aria-label={"Edit " + item.title}>Edit</button>
                        <button className="icon-button danger-icon" onClick={() => void deleteTransaction(item)} type="button" aria-label={"Reverse " + item.title}>Reverse</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="accounts-ledger-note">
        <div><ShieldCheck size={17} /><strong>One journal, consistent balances</strong></div>
        <p>New income and expenses are double-entry journal transactions. Editing creates a reversal and replacement; deleting creates a reversal. The original records remain in the audit history. Budgets, goals and converted reports will be moved onto this ledger in the next integration milestone.</p>
      </section>

      {dialog && selectedAccount && (
        <div className="modal-backdrop">
          <section className="dialog ledger-dialog" role="dialog" aria-modal="true" aria-labelledby="ledger-transaction-dialog-title">
            <div className="dialog-heading">
              <div><p className="eyebrow">{editing ? "CORRECT JOURNAL ENTRY" : "NEW JOURNAL ENTRY"}</p><h2 id="ledger-transaction-dialog-title">{editing ? "Edit transaction" : "Add transaction"}</h2></div>
              <button className="icon-button" onClick={() => setDialog(false)} type="button" aria-label="Close"><X size={18} /></button>
            </div>
            <form onSubmit={(event) => void submitTransaction(event)}>
              <div className="segmented-switch">
                <button className={direction === "expense" ? "segment active expense" : "segment"} type="button" onClick={() => { setDirection("expense"); setCategory(EXPENSE_CATEGORIES[0]); }}><ArrowUpRight size={15} />Expense</button>
                <button className={direction === "income" ? "segment active income" : "segment"} type="button" onClick={() => { setDirection("income"); setCategory(INCOME_CATEGORIES[0]); }}><ArrowDownLeft size={15} />Income</button>
              </div>
              <Field label="Description"><input autoFocus maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Groceries, salary or rent" /></Field>
              <div className="ledger-form-grid">
                <Field label="Category">
                  <select value={category} onChange={(event) => setCategory(event.target.value)}>
                    {categories.map((item) => <option key={item}>{item}</option>)}
                  </select>
                </Field>
                <Field label="Date"><input type="date" value={date} max={todayISO()} onChange={(event) => setDate(event.target.value)} /></Field>
              </div>
              <Field label="Account">
                <select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                  {userAccounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currencyCode}</option>)}
                </select>
              </Field>
              <Field label={"Amount (" + selectedAccount.currencyCode + ")"} hint={"This entry changes " + selectedAccount.name + " and the " + (direction === "income" ? "income" : "expense") + " category ledger."}>
                <input autoFocus={false} inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder={getCurrencyMetadata(selectedAccount.currencyCode).minorUnits === 0 ? "0" : "0.00"} />
              </Field>
              {selectedAccount.currencyCode !== workspace.ledgerCurrencyCode && (
                <Field label={"Exchange rate · 1 " + selectedAccount.currencyCode + " = ? " + workspace.ledgerCurrencyCode} hint="Enter the transaction-date rate. Historical quotes are stored with the journal entry.">
                  <input inputMode="decimal" value={rateInput} onChange={(event) => setRateInput(event.target.value)} placeholder="e.g. 122.50" />
                </Field>
              )}
              <Field label="Note (optional)"><textarea rows={2} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add a little context..." /></Field>
              {formError && <p className="form-error" role="alert">{formError}</p>}
              <div className="ledger-dialog-note"><CircleAlert size={15} />This posts balanced entries in {workspace.ledgerCurrencyCode}. The original account currency amount is preserved.</div>
              <div className="dialog-actions">
                <button className="button-secondary" onClick={() => setDialog(false)} type="button">Cancel</button>
                <button className="button-primary" disabled={busy} type="submit"><Plus size={15} />{editing ? "Post correction" : "Post transaction"}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
