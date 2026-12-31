import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  Building2,
  CircleAlert,
  Download,
  Landmark,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import {
  listSupportedCurrencies,
  formatMinorUnits,
  getCurrencyMetadata,
  parseAmountToMinorUnits,
  type CurrencyCode,
} from "../lib/currency";
import {
  createTransferEntry,
  type ExchangeRateQuote,
  type LedgerAccount,
} from "../data/ledger";
import {
  accountBalance,
  accountBalanceAsOf,
  addJournalEntry,
  createAccountWithOpeningBalance,
  createEmptyLedgerWorkspace,
  deactivateAccount,
  migrateLegacyWorkspaceToLedger,
  makeLedgerBackup,
  validateLedgerBackup,
  parseRateToRational,
  recordReconciliation,
  validateLedgerWorkspace,
  type LedgerWorkspaceData,
} from "../data/ledgerWorkspace";
import type { WorkspaceData } from "../data/model";
import { loadLedgerWorkspace, saveLedgerWorkspace } from "../lib/storage";

type Props = {
  legacyWorkspace: WorkspaceData;
  onNotice: (message: string) => void;
};

type AccountKind = "asset" | "liability";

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

function parseNonNegativeAmount(value: string, currencyCode: string): number | null {
  const normalized = value.trim();
  if (normalized === "") return 0;
  const zeroMatch = /^0(?:\.(\d+))?$/.exec(normalized);
  if (zeroMatch) {
    const fraction = zeroMatch[1] ?? "";
    if (fraction.length > getCurrencyMetadata(currencyCode).minorUnits) return null;
    if (/^0*$/.test(fraction)) return 0;
  }
  return parseAmountToMinorUnits(normalized, currencyCode);
}

function parseSignedAmount(value: string, currencyCode: string): number | null {
  const normalized = value.trim();
  if (normalized === "0" || normalized === "+0" || normalized === "-0") return 0;
  const negative = normalized.startsWith("-");
  const unsigned = normalized.replace(/^[+-]/, "");
  const amount = parseAmountToMinorUnits(unsigned, currencyCode);
  return amount === null ? null : negative ? -amount : amount;
}

function AccountIcon({ name }: { name: string }) {
  const normalized = name.toLowerCase();
  if (normalized.includes("cash")) return <Wallet size={19} />;
  if (normalized.includes("bkash") || normalized.includes("nagad") || normalized.includes("wallet")) return <Smartphone size={19} />;
  if (normalized.includes("bank")) return <Landmark size={19} />;
  return <Building2 size={19} />;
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

function amountInputString(amountMinor: number, currencyCode: string): string {
  const precision = getCurrencyMetadata(currencyCode).minorUnits;
  const factor = 10n ** BigInt(precision);
  const absolute = BigInt(Math.abs(amountMinor));
  const whole = absolute / factor;
  const fraction = absolute % factor;
  const sign = amountMinor < 0 ? "-" : "";
  return sign + whole.toString() + (precision === 0 ? "" : "." + fraction.toString().padStart(precision, "0"));
}


export default function AccountsPage({ legacyWorkspace, onNotice }: Props) {
  const [workspace, setWorkspace] = useState<LedgerWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<"account" | "transfer" | null>(null);
  const [accountName, setAccountName] = useState("");
  const [accountKind, setAccountKind] = useState<AccountKind>("asset");
  const [accountCurrency, setAccountCurrency] = useState<CurrencyCode>("BDT");
  const [openingAmount, setOpeningAmount] = useState("");
  const [openingRate, setOpeningRate] = useState("");
  const [openingDate, setOpeningDate] = useState(todayISO());
  const [formError, setFormError] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [destinationId, setDestinationId] = useState("");
  const [sourceAmount, setSourceAmount] = useState("");
  const [destinationAmount, setDestinationAmount] = useState("");
  const [sourceRate, setSourceRate] = useState("");
  const [destinationRate, setDestinationRate] = useState("");
  const [transferDate, setTransferDate] = useState(todayISO());
  const [reconcileId, setReconcileId] = useState("");
  const [statementBalance, setStatementBalance] = useState("");
  const [statementDate, setStatementDate] = useState(todayISO());
  const [reconcileNote, setReconcileNote] = useState("");
  const ledgerBackupInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let mounted = true;
    loadLedgerWorkspace()
      .then((value) => {
        if (!mounted) return;
        if (value === null || value === undefined) {
          setWorkspace(createEmptyLedgerWorkspace("BDT"));
          return;
        }
        const validated = validateLedgerWorkspace(value);
        if (!validated) throw new Error("The saved account ledger failed validation. Your existing workspace has not been overwritten.");
        setWorkspace(validated);
      })
      .catch((reason: unknown) => {
        if (mounted) setError(reason instanceof Error ? reason.message : "Could not open the local ledger.");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => { mounted = false; };
  }, []);

  async function persist(next: LedgerWorkspaceData, message: string): Promise<boolean> {
    const validated = validateLedgerWorkspace(next);
    if (!validated) {
      setError("The proposed change failed ledger validation and was not saved.");
      return false;
    }
    setBusy(true);
    setError("");
    try {
      await saveLedgerWorkspace(validated);
      setWorkspace(validated);
      onNotice(message);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The account change could not be saved.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const userAccounts = useMemo(
    () => (workspace?.accounts ?? []).filter((account) =>
      ["asset", "liability"].includes(account.accountType) && !account.id.startsWith("system-"),
    ),
    [workspace],
  );

  const realAccounts = useMemo(
    () => userAccounts.filter((account) => !account.id.startsWith("legacy-")),
    [userAccounts],
  );

  const activeTransferAccounts = useMemo(
    () => realAccounts.filter((account) => account.active),
    [realAccounts],
  );

  const currencySummaries = useMemo(() => {
    if (!workspace) return [];
    const totals = new Map<string, { assets: number; liabilities: number }>();
    for (const account of realAccounts.filter((item) => item.active)) {
      const current = totals.get(account.currencyCode) ?? { assets: 0, liabilities: 0 };
      const balance = accountBalance(workspace, account.id);
      if (account.accountType === "asset") current.assets += balance;
      else current.liabilities += balance;
      totals.set(account.currencyCode, current);
    }
    return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [workspace, realAccounts]);

  const canImportLegacy = Boolean(
    workspace &&
    !workspace.migration &&
    workspace.entries.length === 0 &&
    userAccounts.length === 0 &&
    legacyWorkspace.transactions.length > 0,
  );

  const sourceAccount = activeTransferAccounts.find((account) => account.id === sourceId);
  const destinationAccount = activeTransferAccounts.find((account) => account.id === destinationId);
  const sameTransferCurrency = Boolean(
    sourceAccount && destinationAccount &&
    sourceAccount.currencyCode === destinationAccount.currencyCode,
  );

  async function changeLedgerCurrency(code: CurrencyCode) {
    if (!workspace) return;
    const hasUserRecords = workspace.entries.length > 0 || userAccounts.length > 0;
    if (hasUserRecords) return;
    const empty = createEmptyLedgerWorkspace(code);
    empty.displayCurrencyCode = workspace.displayCurrencyCode;
    await persist(empty, "Workspace ledger currency updated.");
  }

  async function changeDisplayCurrency(code: CurrencyCode) {
    if (!workspace) return;
    await persist({ ...workspace, displayCurrencyCode: code }, "Display currency preference saved.");
  }

  function exportLedgerBackup() {
    if (!workspace) return;
    try {
      const backup = makeLedgerBackup(workspace);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "takaflow-ledger-backup-" + todayISO() + ".json";
      anchor.click();
      URL.revokeObjectURL(url);
      onNotice("Full account ledger backup exported.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The ledger backup could not be exported.");
    }
  }

  async function importLedgerBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 20 * 1024 * 1024) {
        setError("That ledger backup is larger than the 20 MB import limit.");
        return;
      }
      const parsed: unknown = JSON.parse(await file.text());
      const restored = validateLedgerBackup(parsed);
      if (!restored) {
        setError("This is not a valid TakaFlow schema-v2 ledger backup.");
        return;
      }
      if (!window.confirm("Restore this ledger backup? It will replace the account ledger currently stored in this browser. Your original v1 transaction workspace will remain separate.")) return;
      await persist(restored, "Account ledger restored from backup.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The selected ledger backup could not be read.");
    } finally {
      event.target.value = "";
    }
  }

  async function importLegacyRecords() {
    if (!workspace || !canImportLegacy) return;
    if (!window.confirm(
      "Copy your existing BDT transactions, budgets, and savings goals into the new ledger? Because the source workspace is BDT-only, the new ledger currency will be set to BDT even if you selected another currency while the ledger was empty. This creates a separate copy; your current transaction workspace remains untouched. The imported balance will be marked as unreconciled.",
    )) return;
    try {
      const migrated = migrateLegacyWorkspaceToLedger(legacyWorkspace);
      await persist(migrated, "Your existing records were copied into the new ledger. The original workspace is unchanged.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The existing records could not be migrated.");
    }
  }

  function openAccountDialog() {
    setAccountName("");
    setAccountKind("asset");
    setAccountCurrency(workspace?.ledgerCurrencyCode ?? "BDT");
    setOpeningAmount("");
    setOpeningRate("");
    setOpeningDate(todayISO());
    setFormError("");
    setDialog("account");
  }

  async function submitAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace) return;
    if (!accountName.trim()) {
      setFormError("Give this account a name.");
      return;
    }
    const parsedAmount = parseNonNegativeAmount(openingAmount, accountCurrency);
    if (parsedAmount === null) {
      setFormError("Enter a valid positive opening balance using the selected currency's decimal precision.");
      return;
    }

    let rate: ExchangeRateQuote | undefined;
    if (parsedAmount > 0 && accountCurrency !== workspace.ledgerCurrencyCode) {
      const rational = parseRateToRational(openingRate);
      if (!rational) {
        setFormError("Enter the functional-currency value of one unit of this account's currency, up to six decimal places.");
        return;
      }
      rate = {
        id: newId("rate"),
        baseCurrencyCode: accountCurrency,
        quoteCurrencyCode: workspace.ledgerCurrencyCode,
        rateNumerator: rational.numerator,
        rateDenominator: rational.denominator,
        effectiveAt: openingDate,
        source: "manual-opening-balance",
      };
    }

    try {
      const account: LedgerAccount = {
        id: newId("account"),
        name: accountName.trim(),
        currencyCode: accountCurrency,
        accountType: accountKind,
        active: true,
        reconciliationRequired: parsedAmount > 0,
      };
      const next = createAccountWithOpeningBalance(workspace, {
        account,
        amountMinor: parsedAmount,
        date: openingDate,
        rate,
        entryId: newId("opening"),
      });
      if (await persist(next, "Account created on this device.")) setDialog(null);
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : "The account could not be created.");
    }
  }

  function openTransferDialog() {
    if (activeTransferAccounts.length < 2) {
      setError("Create at least two active accounts before recording a transfer.");
      return;
    }
    setSourceId(activeTransferAccounts[0].id);
    setDestinationId(activeTransferAccounts[1].id);
    setSourceAmount("");
    setDestinationAmount("");
    setSourceRate("");
    setDestinationRate("");
    setTransferDate(todayISO());
    setFormError("");
    setDialog("transfer");
  }

  async function submitTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace || !sourceAccount || !destinationAccount) {
      setFormError("Choose two active accounts.");
      return;
    }
    if (sourceAccount.id === destinationAccount.id) {
      setFormError("Choose two different accounts.");
      return;
    }
    const ledgerCurrencyCode = workspace.ledgerCurrencyCode;

    const fromAmount = parseAmountToMinorUnits(sourceAmount, sourceAccount.currencyCode);
    const toAmount = parseAmountToMinorUnits(
      sameTransferCurrency ? sourceAmount : destinationAmount,
      destinationAccount.currencyCode,
    );
    if (fromAmount === null || toAmount === null) {
      setFormError("Enter valid positive amounts using each account's currency precision.");
      return;
    }

    function makeQuote(account: LedgerAccount, enteredRate: string, label: string): ExchangeRateQuote | null {
      if (account.currencyCode === ledgerCurrencyCode) {
        return {
          id: newId("rate"),
          baseCurrencyCode: account.currencyCode,
          quoteCurrencyCode: ledgerCurrencyCode,
          rateNumerator: 1,
          rateDenominator: 1,
          effectiveAt: transferDate,
          source: "identity",
        };
      }
      const rational = parseRateToRational(enteredRate);
      if (!rational) {
        setFormError("Enter a valid " + label + " exchange rate.");
        return null;
      }
      return {
        id: newId("rate"),
        baseCurrencyCode: account.currencyCode,
        quoteCurrencyCode: ledgerCurrencyCode,
        rateNumerator: rational.numerator,
        rateDenominator: rational.denominator,
        effectiveAt: transferDate,
        source: "manual-transfer",
      };
    }

    const fromRate = makeQuote(sourceAccount, sourceRate, "source");
    if (!fromRate) return;
    const toRate = sameTransferCurrency
      ? { ...fromRate, id: newId("rate") }
      : makeQuote(destinationAccount, destinationRate, "destination");
    if (!toRate) return;

    try {
      const fxAccount = workspace.accounts.find((account) => account.id === "system-fx-adjustment");
      if (!fxAccount) throw new Error("The foreign-exchange adjustment account is missing.");
      const entry = createTransferEntry({
        id: newId("transfer"),
        date: transferDate,
        description: "Transfer · " + sourceAccount.name + " to " + destinationAccount.name,
        functionalCurrencyCode: ledgerCurrencyCode,
        sourceAccount,
        destinationAccount,
        sourceAmountMinor: fromAmount,
        destinationAmountMinor: toAmount,
        sourceRate: fromRate,
        destinationRate: toRate,
        fxAdjustmentAccount: fxAccount,
      });
      const next = addJournalEntry(workspace, entry, [fromRate, toRate]);
      if (await persist(next, "Transfer recorded. Account balances have been updated.")) setDialog(null);
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : "The transfer could not be recorded.");
    }
  }

  function beginReconciliation(account: LedgerAccount) {
    setFormError("");
    const date = todayISO();
    setReconcileId(account.id);
    setStatementDate(date);
    setStatementBalance(amountInputString(accountBalanceAsOf(workspace!, account.id, date), account.currencyCode));
    setReconcileNote("");
  }

  async function submitReconciliation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace) return;
    const account = userAccounts.find((item) => item.id === reconcileId);
    if (!account) {
      setFormError("The selected account is no longer available.");
      return;
    }
    const parsed = parseSignedAmount(statementBalance, account.currencyCode);
    if (parsed === null) {
      setFormError("Enter a valid statement balance. Negative balances are allowed for overdrafts.");
      return;
    }
    try {
      const next = recordReconciliation(workspace, {
        id: newId("reconciliation"),
        accountId: account.id,
        statementDate,
        statementBalanceMinor: parsed,
        note: reconcileNote.trim(),
        createdAt: new Date().toISOString(),
      });
      if (await persist(next, "Reconciliation snapshot saved. The ledger itself was not changed.")) {
        setReconcileId("");
      }
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : "The reconciliation could not be saved.");
    }
  }

  async function archiveAccount(account: LedgerAccount) {
    if (!workspace || !account.active) return;
    const referenced = workspace.entries.some((entry) => entry.postings.some((posting) => posting.accountId === account.id));
    const message = referenced
      ? "Archive this account? Its history will remain in the ledger, but it will no longer be available for new transfers."
      : "Archive this account? It will remain in your records but no longer be available for new transfers.";
    if (!window.confirm(message)) return;
    try {
      await persist(deactivateAccount(workspace, account.id), "Account archived. Its history remains available.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The account could not be archived.");
    }
  }

  if (loading || !workspace) {
    return (
      <section className="panel accounts-loading">
        <span className="accounts-spinner"><RefreshCw size={18} /></span>
        <strong>{loading ? "Opening the account ledger…" : "Account ledger unavailable"}</strong>
        {error && <p role="alert">{error}</p>}
      </section>
    );
  }

  const canChangeLedgerCurrency = !workspace.migration && workspace.entries.length === 0 && userAccounts.length === 0 && workspace.budgets.length === 0 && workspace.goals.length === 0;
  const latestReconciliation = (accountId: string) => workspace.reconciliations
    .filter((item) => item.accountId === accountId)
    .sort((a, b) => b.statementDate.localeCompare(a.statementDate))[0];

  return (
    <div className="accounts-page">
      {error && <div className="storage-warning" role="alert"><CircleAlert size={17} /><span>{error}</span></div>}

      <section className="accounts-setup-panel">
        <div className="accounts-setup-copy">
          <span className="accounts-kicker"><ShieldCheck size={14} /> LOCAL FINANCIAL LEDGER</span>
          <h2>Your accounts, in one place.</h2>
          <p>Balances are calculated from saved ledger entries. Account currencies stay separate; TakaFlow never adds USD to BDT and calls it a total.</p>
        </div>
        <div className="accounts-currency-settings">
          <label>
            <span>Ledger currency</span>
            <select value={workspace.ledgerCurrencyCode} disabled={!canChangeLedgerCurrency || busy} onChange={(event) => void changeLedgerCurrency(event.target.value as CurrencyCode)}>
              {listSupportedCurrencies().map((currency) => <option key={currency.code} value={currency.code}>{currency.code} · {currency.name}</option>)}
            </select>
            <small>{canChangeLedgerCurrency ? "Choose once before posting activity." : "Locked after the first account or journal entry."}</small>
          </label>
          <label>
            <span>Display preference</span>
            <select value={workspace.displayCurrencyCode} disabled={busy} onChange={(event) => void changeDisplayCurrency(event.target.value as CurrencyCode)}>
              {listSupportedCurrencies().map((currency) => <option key={currency.code} value={currency.code}>{currency.code} · {currency.name}</option>)}
            </select>
            <small>Saved as a preference for future converted reports. Current account balances remain shown in each account currency.</small>
          </label>
        </div>
      </section>

      {canImportLegacy && (
        <section className="legacy-import-banner">
          <div className="legacy-import-icon"><ArrowDownLeft size={18} /></div>
          <div className="legacy-import-copy">
            <strong>Bring your existing TakaFlow records into the ledger</strong>
            <p>{legacyWorkspace.transactions.length} transactions, {legacyWorkspace.budgets.length} budgets and {legacyWorkspace.goals.length} savings goals can be copied. Your original workspace will remain untouched.</p>
          </div>
          <button className="button-secondary" disabled={busy} onClick={() => void importLegacyRecords()} type="button">Import existing records</button>
        </section>
      )}

      {workspace.migration && (
        <div className="legacy-reconciliation-notice">
          <CircleAlert size={17} />
          <span><strong>Imported history needs reconciliation.</strong> The old app did not track opening balances or actual accounts. TakaFlow preserved the recorded activity but did not invent current bank, wallet or cash balances.</span>
        </div>
      )}

      <div className="accounts-toolbar">
        <div>
          <p className="eyebrow">YOUR MONEY LOCATIONS</p>
          <h2>Accounts <span>{realAccounts.length}</span></h2>
          <small className="accounts-save-status">{busy ? "Saving ledger…" : "Saved locally in this browser"}</small>
        </div>
        <div className="accounts-actions">
          <button className="button-secondary" disabled={busy} onClick={exportLedgerBackup} type="button"><Download size={15} />Backup ledger</button>
          <button className="button-secondary" disabled={busy} onClick={() => ledgerBackupInputRef.current?.click()} type="button"><Upload size={15} />Restore</button>
          <input ref={ledgerBackupInputRef} className="visually-hidden" type="file" accept="application/json,.json" onChange={importLedgerBackup} />
          <button className="button-secondary" disabled={busy || activeTransferAccounts.length < 2} onClick={openTransferDialog} type="button"><ArrowLeftRight size={15} />New transfer</button>
          <button className="button-primary" disabled={busy} onClick={openAccountDialog} type="button"><Plus size={16} />Add account</button>
        </div>
      </div>

      {currencySummaries.length > 0 && (
        <div className="currency-summary-grid">
          {currencySummaries.map(([code, totals]) => (
            <article className="currency-summary-card" key={code}>
              <div className="currency-summary-head"><span>{code}</span><small>{getCurrencyMetadata(code).name}</small></div>
              <div className="currency-summary-line"><span>Assets</span><strong>{formatMinorUnits(totals.assets, code)}</strong></div>
              <div className="currency-summary-line"><span>Liabilities</span><strong>{formatMinorUnits(totals.liabilities, code)}</strong></div>
              <div className="currency-summary-line total"><span>Net in {code}</span><strong>{formatMinorUnits(totals.assets - totals.liabilities, code)}</strong></div>
            </article>
          ))}
        </div>
      )}

      {userAccounts.length === 0 ? (
        <section className="panel">
          <div className="accounts-empty">
            <span className="accounts-empty-icon"><Wallet size={23} /></span>
            <h3>Your financial workspace starts with an account.</h3>
            <p>Add the places where you keep money, such as cash, a bank account or a mobile wallet. Each account can use its own currency.</p>
            <button className="button-primary" disabled={busy} onClick={openAccountDialog} type="button"><Plus size={16} />Create your first account</button>
          </div>
        </section>
      ) : (
        <div className="accounts-grid">
          {userAccounts.map((account) => {
            const balance = accountBalance(workspace, account.id);
            const reconciliation = latestReconciliation(account.id);
            const isLegacy = account.id.startsWith("legacy-");
            return (
              <article className={"panel account-card" + (!account.active ? " account-inactive" : "")} key={account.id}>
                <div className="account-card-head">
                  <span className="account-icon"><AccountIcon name={account.name} /></span>
                  <div className="account-card-menu">
                    {!account.active ? <span className="account-state">Archived</span> : isLegacy ? <span className="account-state warning">Imported</span> : <span className="account-state active">Active</span>}
                  </div>
                </div>
                <div className="account-card-type">{account.accountType === "liability" ? "LIABILITY" : "ASSET"} · {account.currencyCode}</div>
                <h3>{account.name}</h3>
                <strong className="account-balance">{formatMinorUnits(balance, account.currencyCode)}</strong>
                {isLegacy ? (
                  <div className="account-warning"><CircleAlert size={14} />Historical net activity, not a verified current balance.</div>
                ) : account.reconciliationRequired ? (
                  <div className="account-warning"><CircleAlert size={14} />Reconciliation needed</div>
                ) : reconciliation ? (
                  <div className="account-reconciled"><ShieldCheck size={14} />Matched on {reconciliation.statementDate}</div>
                ) : (
                  <div className="account-hint">Calculated from posted entries</div>
                )}
                {reconciliation && (
                  <div className="account-reconciliation-detail">
                    Last statement difference: <strong>{formatMinorUnits(reconciliation.differenceMinor, account.currencyCode)}</strong>
                  </div>
                )}
                <div className="account-card-actions">
                  <button className="button-secondary compact" disabled={!account.active || isLegacy || busy} onClick={() => {
                    setFormError("");
                    beginReconciliation(account);
                  }} type="button">Reconcile</button>
                  {account.active && !isLegacy && <button className="account-archive-link" disabled={busy} onClick={() => void archiveAccount(account)} type="button">Archive</button>}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {workspace.entries.length > 0 && (
        <section className="panel ledger-activity-panel">
          <div className="panel-heading">
            <div><p className="eyebrow">POSTED JOURNAL</p><h2>Ledger activity</h2></div>
            <span className="panel-period">{workspace.entries.length} entries</span>
          </div>
          <div className="ledger-activity-list">
            {[...workspace.entries].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 20).map((entry) => (
              <article className="ledger-activity-row" key={entry.id}>
                <div className="ledger-activity-date">{entry.date}</div>
                <div className="ledger-activity-main">
                  <strong>{entry.description}</strong>
                  <small>{entry.entryType.replaceAll("_", " ")} · {entry.functionalCurrencyCode} ledger</small>
                  <div className="ledger-posting-list">
                    {entry.postings.map((posting, index) => {
                      const account = workspace.accounts.find((item) => item.id === posting.accountId);
                      return <span key={entry.id + "-" + index}>{account?.name ?? posting.accountId}: {formatMinorUnits(posting.amountMinor, account?.currencyCode ?? workspace.ledgerCurrencyCode)}</span>;
                    })}
                  </div>
                </div>
              </article>
            ))}
          </div>
          {workspace.entries.length > 20 && <p className="ledger-activity-footnote">Showing the latest 20 entries. All records remain in your ledger backup.</p>}
        </section>
      )}

      <section className="accounts-ledger-note">
        <div><ShieldCheck size={17} /><strong>Local by design</strong></div>
        <p>Accounts and journal entries are saved in this browser's IndexedDB database. This milestone does not connect to banks, wallets or a cloud service. Use Backup ledger to export these accounts, entries, exchange rates and reconciliation records. The older workspace backup remains separate during this migration stage.</p>
      </section>

      {dialog === "account" && (
        <div className="modal-backdrop">
          <section className="dialog ledger-dialog" role="dialog" aria-modal="true" aria-labelledby="account-dialog-title">
            <div className="dialog-heading">
              <div><p className="eyebrow">NEW ACCOUNT</p><h2 id="account-dialog-title">Add an account</h2></div>
              <button className="icon-button" onClick={() => setDialog(null)} type="button" aria-label="Close"><X size={18} /></button>
            </div>
            <form onSubmit={submitAccount}>
              <Field label="Account name"><input autoFocus maxLength={100} value={accountName} onChange={(event) => setAccountName(event.target.value)} placeholder="e.g. Daily cash, City Bank, bKash" /></Field>
              <div className="ledger-form-grid">
                <Field label="Account type">
                  <select value={accountKind} onChange={(event) => setAccountKind(event.target.value as AccountKind)}><option value="asset">Asset · money you hold</option><option value="liability">Liability · money you owe</option></select>
                </Field>
                <Field label="Currency">
                  <select value={accountCurrency} onChange={(event) => setAccountCurrency(event.target.value as CurrencyCode)}>
                    {listSupportedCurrencies().map((currency) => <option key={currency.code} value={currency.code}>{currency.code} · {currency.name}</option>)}
                  </select>
                </Field>
              </div>
              <Field label={"Opening balance (" + accountCurrency + ")"} hint="Leave blank or enter 0 if this account starts empty.">
                <input inputMode="decimal" value={openingAmount} onChange={(event) => setOpeningAmount(event.target.value)} placeholder="0" />
              </Field>
              {accountCurrency !== workspace.ledgerCurrencyCode && openingAmount.trim() !== "" && parseNonNegativeAmount(openingAmount, accountCurrency) !== 0 && (
                <Field label={"Exchange rate · 1 " + accountCurrency + " = ? " + workspace.ledgerCurrencyCode} hint="Manual historical rate for valuing this opening balance. Up to six decimal places.">
                  <input inputMode="decimal" value={openingRate} onChange={(event) => setOpeningRate(event.target.value)} placeholder="e.g. 122.50" />
                </Field>
              )}
              <Field label="Balance date"><input type="date" value={openingDate} max={todayISO()} onChange={(event) => setOpeningDate(event.target.value)} /></Field>
              {formError && <p className="form-error" role="alert">{formError}</p>}
              <div className="ledger-dialog-note"><CircleAlert size={15} />An opening balance creates a journal entry against Opening balance equity. It is not income.</div>
              <div className="dialog-actions">
                <button className="button-secondary" onClick={() => setDialog(null)} type="button">Cancel</button>
                <button className="button-primary" disabled={busy} type="submit"><Plus size={15} />Save account</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {dialog === "transfer" && (
        <div className="modal-backdrop">
          <section className="dialog ledger-dialog" role="dialog" aria-modal="true" aria-labelledby="transfer-dialog-title">
            <div className="dialog-heading">
              <div><p className="eyebrow">MOVE MONEY</p><h2 id="transfer-dialog-title">New transfer</h2></div>
              <button className="icon-button" onClick={() => setDialog(null)} type="button" aria-label="Close"><X size={18} /></button>
            </div>
            <form onSubmit={submitTransfer}>
              <Field label="From account">
                <select value={sourceId} onChange={(event) => {
                  setSourceId(event.target.value);
                  const nextSource = activeTransferAccounts.find((item) => item.id === event.target.value);
                  const currentDestination = activeTransferAccounts.find((item) => item.id === destinationId);
                  if (nextSource && currentDestination?.id === nextSource.id) {
                    setDestinationId(activeTransferAccounts.find((item) => item.id !== nextSource.id)?.id ?? "");
                  }
                  setDestinationAmount("");
                }}>
                  {activeTransferAccounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currencyCode}</option>)}
                </select>
              </Field>
              <Field label={"Amount (" + (sourceAccount?.currencyCode ?? "") + ")"}>
                <input autoFocus inputMode="decimal" value={sourceAmount} onChange={(event) => {
                  setSourceAmount(event.target.value);
                  if (sameTransferCurrency) setDestinationAmount(event.target.value);
                }} placeholder="0.00" />
              </Field>
              <Field label="To account">
                <select value={destinationId} onChange={(event) => {
                  setDestinationId(event.target.value);
                  const nextDestination = activeTransferAccounts.find((item) => item.id === event.target.value);
                  if (sourceAccount && nextDestination?.currencyCode === sourceAccount.currencyCode) {
                    setDestinationAmount(sourceAmount);
                  } else {
                    setDestinationAmount("");
                  }
                }}>
                  {activeTransferAccounts.filter((account) => account.id !== sourceId).map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currencyCode}</option>)}
                </select>
              </Field>
              {sameTransferCurrency ? (
                <Field label={"Received amount (" + (destinationAccount?.currencyCode ?? "") + ")"} hint="Same-currency transfers must use equal amounts. Record any fee separately.">
                  <input readOnly value={sourceAmount} />
                </Field>
              ) : (
                <Field label={"Received amount (" + (destinationAccount?.currencyCode ?? "") + ")"}>
                  <input inputMode="decimal" value={destinationAmount} onChange={(event) => setDestinationAmount(event.target.value)} placeholder="Amount received" />
                </Field>
              )}
              {sourceAccount && sourceAccount.currencyCode !== workspace.ledgerCurrencyCode && (
                <Field label={"Source rate · 1 " + sourceAccount.currencyCode + " = ? " + workspace.ledgerCurrencyCode}>
                  <input inputMode="decimal" value={sourceRate} onChange={(event) => setSourceRate(event.target.value)} placeholder="Manual historical rate" />
                </Field>
              )}
              {destinationAccount && destinationAccount.currencyCode !== workspace.ledgerCurrencyCode && (
                <Field label={"Destination rate · 1 " + destinationAccount.currencyCode + " = ? " + workspace.ledgerCurrencyCode}>
                  <input inputMode="decimal" value={sameTransferCurrency ? sourceRate : destinationRate} onChange={(event) => {
                    if (sameTransferCurrency) setSourceRate(event.target.value);
                    else setDestinationRate(event.target.value);
                  }} placeholder="Manual historical rate" />
                </Field>
              )}
              <Field label="Transfer date"><input type="date" value={transferDate} max={todayISO()} onChange={(event) => setTransferDate(event.target.value)} /></Field>
              {formError && <p className="form-error" role="alert">{formError}</p>}
              <div className="ledger-dialog-note"><ArrowLeftRight size={15} />Transfers do not count as income or expenses. Cross-currency valuation differences are recorded separately.</div>
              <div className="dialog-actions">
                <button className="button-secondary" onClick={() => setDialog(null)} type="button">Cancel</button>
                <button className="button-primary" disabled={busy} type="submit"><ArrowLeftRight size={15} />Record transfer</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {reconcileId && (
        <div className="modal-backdrop">
          <section className="dialog ledger-dialog" role="dialog" aria-modal="true" aria-labelledby="reconcile-dialog-title">
            <div className="dialog-heading">
              <div><p className="eyebrow">ACCOUNT CHECK</p><h2 id="reconcile-dialog-title">Reconcile balance</h2></div>
              <button className="icon-button" onClick={() => setReconcileId("")} type="button" aria-label="Close"><X size={18} /></button>
            </div>
            <form onSubmit={submitReconciliation}>
              <Field label="Statement balance">
                <input autoFocus inputMode="decimal" value={statementBalance} onChange={(event) => setStatementBalance(event.target.value)} />
              </Field>
              <Field label="Statement date"><input type="date" value={statementDate} max={todayISO()} onChange={(event) => {
                const date = event.target.value;
                setStatementDate(date);
                const selected = userAccounts.find((item) => item.id === reconcileId);
                if (selected && date) setStatementBalance(amountInputString(accountBalanceAsOf(workspace, selected.id, date), selected.currencyCode));
              }} /></Field>
              <Field label="Note (optional)"><textarea rows={3} maxLength={500} value={reconcileNote} onChange={(event) => setReconcileNote(event.target.value)} placeholder="Reference, statement details or discrepancy notes" /></Field>
              {formError && <p className="form-error" role="alert">{formError}</p>}
              <div className="ledger-dialog-note"><CircleAlert size={15} />TakaFlow pre-fills the recorded balance as of the selected date. Adjust it to match the statement. This saves a snapshot and does not change ledger entries.</div>
              <div className="dialog-actions">
                <button className="button-secondary" onClick={() => setReconcileId("")} type="button">Cancel</button>
                <button className="button-primary" disabled={busy} type="submit"><ShieldCheck size={15} />Save reconciliation</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
