import {
  convertMinorUnits,
  getCurrencyMetadata,
  type CurrencyCode,
} from "../lib/currency";
import {
  calculateAccountBalanceMinor,
  validateJournalEntry,
  type ExchangeRateQuote,
  type JournalEntry,
  type LedgerAccount,
} from "./ledger";
import {
  migrateWorkspaceV1BackupToV2,
  type WorkspaceBudgetV2,
  type WorkspaceGoalV2,
} from "./migrations";
import { makeBackup, type WorkspaceData } from "./model";

export type ReconciliationSnapshot = {
  id: string;
  accountId: string;
  statementDate: string;
  statementBalanceMinor: number;
  recordedBalanceMinor: number;
  differenceMinor: number;
  note: string;
  createdAt: string;
};

export type LedgerWorkspaceData = {
  schemaVersion: 2;
  ledgerCurrencyCode: CurrencyCode;
  displayCurrencyCode: CurrencyCode;
  accounts: LedgerAccount[];
  entries: JournalEntry[];
  exchangeRates: ExchangeRateQuote[];
  reconciliations: ReconciliationSnapshot[];
  budgets: WorkspaceBudgetV2[];
  goals: WorkspaceGoalV2[];
  migration?: {
    sourceSchemaVersion: 1;
    migratedAt: string;
    reconciliationRequired: true;
  };
};

export type OpeningBalanceInput = {
  account: LedgerAccount;
  amountMinor: number;
  date: string;
  rate?: ExchangeRateQuote;
  entryId: string;
};

const MAX_SAFE = Number.MAX_SAFE_INTEGER;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown, max = 160): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && Math.abs(value) <= MAX_SAFE;
}

function gcd(left: bigint, right: bigint): bigint {
  let a = left < 0n ? -left : left;
  let b = right < 0n ? -right : right;
  while (b !== 0n) {
    const remainder = a % b;
    a = b;
    b = remainder;
  }
  return a;
}

export function parseRateToRational(value: string): { numerator: number; denominator: number } | null {
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,6}))?$/.exec(value.trim());
  if (!match) return null;
  const fractionText = match[2] ?? "";
  let numerator = BigInt(match[1] + fractionText);
  let denominator = 10n ** BigInt(fractionText.length);
  const divisor = gcd(numerator, denominator);
  numerator /= divisor;
  denominator /= divisor;
  if (
    numerator <= 0n ||
    numerator > BigInt(MAX_SAFE) ||
    denominator > BigInt(MAX_SAFE)
  ) return null;
  return { numerator: Number(numerator), denominator: Number(denominator) };
}

export function createEmptyLedgerWorkspace(
  ledgerCurrencyCode: CurrencyCode = "BDT",
): LedgerWorkspaceData {
  getCurrencyMetadata(ledgerCurrencyCode);
  return {
    schemaVersion: 2,
    ledgerCurrencyCode,
    displayCurrencyCode: ledgerCurrencyCode,
    accounts: [
      {
        id: "system-opening-equity",
        name: "Opening balance equity",
        currencyCode: ledgerCurrencyCode,
        accountType: "equity",
        active: true,
        reconciliationRequired: false,
      },
      {
        id: "system-fx-adjustment",
        name: "Foreign exchange adjustment",
        currencyCode: ledgerCurrencyCode,
        accountType: "expense",
        active: true,
        reconciliationRequired: false,
      },
    ],
    entries: [],
    exchangeRates: [],
    reconciliations: [],
    budgets: [],
    goals: [],
  };
}

export function validateLedgerWorkspace(value: unknown): LedgerWorkspaceData | null {
  try {
    if (
      !isRecord(value) ||
      value.schemaVersion !== 2 ||
      !Array.isArray(value.accounts) ||
      !Array.isArray(value.entries) ||
      !Array.isArray(value.exchangeRates) ||
      !Array.isArray(value.reconciliations) ||
      !Array.isArray(value.budgets) ||
      !Array.isArray(value.goals)
    ) return null;

    getCurrencyMetadata(String(value.ledgerCurrencyCode));
    getCurrencyMetadata(String(value.displayCurrencyCode));

    const accounts: LedgerAccount[] = [];
    const accountIds = new Set<string>();
    for (const item of value.accounts) {
      if (
        !isRecord(item) ||
        !isText(item.id, 100) ||
        accountIds.has(item.id) ||
        !isText(item.name, 100) ||
        !["asset", "liability", "equity", "income", "expense"].includes(String(item.accountType)) ||
        typeof item.active !== "boolean" ||
        typeof item.reconciliationRequired !== "boolean"
      ) return null;
      getCurrencyMetadata(String(item.currencyCode));
      accountIds.add(item.id);
      accounts.push(item as unknown as LedgerAccount);
    }

    const accountMap = new Map(accounts.map((account) => [account.id, account]));
    const exchangeRates: ExchangeRateQuote[] = [];
    const rateIds = new Set<string>();
    for (const item of value.exchangeRates) {
      if (
        !isRecord(item) ||
        !isText(item.id, 100) ||
        rateIds.has(item.id) ||
        !isText(item.source, 100) ||
        !isDate(String(item.effectiveAt).slice(0, 10)) ||
        !isSafeInteger(item.rateNumerator) ||
        !isSafeInteger(item.rateDenominator) ||
        item.rateNumerator <= 0 ||
        item.rateDenominator <= 0
      ) return null;
      getCurrencyMetadata(String(item.baseCurrencyCode));
      getCurrencyMetadata(String(item.quoteCurrencyCode));
      rateIds.add(item.id);
      exchangeRates.push(item as unknown as ExchangeRateQuote);
    }

    const entries: JournalEntry[] = [];
    const entryIds = new Set<string>();
    if (value.entries.length > 250000 || value.accounts.length > 10000 || value.exchangeRates.length > 100000 || value.reconciliations.length > 100000) return null;
    const rateMap = new Map(exchangeRates.map((rate) => [rate.id, rate]));
    for (const item of value.entries) {
      if (!isRecord(item) || !isText(item.id, 100) || entryIds.has(item.id) || !["transaction", "transfer", "opening_balance", "adjustment"].includes(String(item.entryType)) || item.status !== "posted" || !Array.isArray(item.postings)) return null;
      const entry = item as unknown as JournalEntry;
      if (entry.functionalCurrencyCode !== value.ledgerCurrencyCode) return null;
      validateJournalEntry(entry, accountMap);
      for (const quoteId of entry.exchangeRateQuoteIds ?? []) {
        const quote = rateMap.get(quoteId);
        if (!quote || quote.effectiveAt.slice(0, 10) > entry.date || quote.quoteCurrencyCode !== value.ledgerCurrencyCode) return null;
      }
      entryIds.add(entry.id);
      entries.push(entry);
    }

    const reconciliations: ReconciliationSnapshot[] = [];
    const reconciliationIds = new Set<string>();
    for (const item of value.reconciliations) {
      if (
        !isRecord(item) ||
        !isText(item.id, 100) ||
        reconciliationIds.has(item.id) ||
        !isText(item.accountId, 100) ||
        !accountMap.has(item.accountId) ||
        !isDate(String(item.statementDate)) ||
        !isSafeInteger(item.statementBalanceMinor) ||
        !isSafeInteger(item.recordedBalanceMinor) ||
        !isSafeInteger(item.differenceMinor) ||
        typeof item.note !== "string" ||
        item.note.length > 500 ||
        typeof item.createdAt !== "string" ||
        !Number.isFinite(Date.parse(item.createdAt)) ||
        item.differenceMinor !== item.statementBalanceMinor - item.recordedBalanceMinor
      ) return null;
      reconciliationIds.add(item.id);
      reconciliations.push(item as unknown as ReconciliationSnapshot);
    }

    const budgets = value.budgets as WorkspaceBudgetV2[];
    const goals = value.goals as WorkspaceGoalV2[];
    const budgetIds = new Set<string>();
    for (const budget of budgets) {
      if (!isText(budget.id, 100) || budgetIds.has(budget.id) || !isText(budget.category, 80) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(budget.month) || !isSafeInteger(budget.limitMinor) || budget.limitMinor <= 0) return null;
      budgetIds.add(budget.id);
      getCurrencyMetadata(budget.currencyCode);
      if (budget.currencyCode !== value.ledgerCurrencyCode) return null;
    }
    const goalIds = new Set<string>();
    const linkedGoalAccountIds = new Set<string>();
    for (const goal of goals) {
      if (
        !isText(goal.id, 100) ||
        goalIds.has(goal.id) ||
        !isText(goal.title, 120) ||
        !isSafeInteger(goal.targetMinor) ||
        goal.targetMinor <= 0 ||
        !isSafeInteger(goal.savedMinor) ||
        goal.savedMinor < 0 ||
        (goal.legacySavedMinor !== undefined && (!isSafeInteger(goal.legacySavedMinor) || goal.legacySavedMinor < 0)) ||
        (goal.accountId !== undefined && !isText(goal.accountId, 100)) ||
        !isDate(goal.createdAt) ||
        (goal.targetDate !== "" && !isDate(goal.targetDate))
      ) return null;
      goalIds.add(goal.id);
      getCurrencyMetadata(goal.currencyCode);
      if (goal.accountId) {
        const reserve = accountMap.get(goal.accountId);
        if (!reserve || reserve.accountType !== "asset" || reserve.currencyCode !== goal.currencyCode || linkedGoalAccountIds.has(goal.accountId)) return null;
        linkedGoalAccountIds.add(goal.accountId);
      }
    }

    if (value.migration !== undefined && (!isRecord(value.migration) || value.migration.sourceSchemaVersion !== 1 || value.migration.reconciliationRequired !== true || typeof value.migration.migratedAt !== "string" || !Number.isFinite(Date.parse(value.migration.migratedAt)))) return null;

    return {
      schemaVersion: 2,
      ledgerCurrencyCode: value.ledgerCurrencyCode as CurrencyCode,
      displayCurrencyCode: value.displayCurrencyCode as CurrencyCode,
      accounts,
      entries,
      exchangeRates,
      reconciliations,
      budgets: budgets.map((item) => ({ ...item })),
      goals: goals.map((item) => ({ ...item })),
      ...(value.migration ? { migration: value.migration as LedgerWorkspaceData["migration"] } : {}),
    };
  } catch {
    return null;
  }
}

export function createAccountWithOpeningBalance(
  workspace: LedgerWorkspaceData,
  input: OpeningBalanceInput,
): LedgerWorkspaceData {
  const { account, amountMinor, date, entryId, rate } = input;
  if (!["asset", "liability"].includes(account.accountType)) {
    throw new Error("User accounts must be assets or liabilities.");
  }
  if (!account.active) throw new Error("A new account must be active.");
  if (!isText(account.id, 100) || !isText(account.name, 100)) {
    throw new Error("Account ID and name are required.");
  }
  if (workspace.accounts.some((item) => item.id === account.id)) {
    throw new Error("An account with this ID already exists.");
  }
  getCurrencyMetadata(account.currencyCode);
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new Error("Opening balance must be a non-negative safe integer.");
  }
  if (!isDate(date)) throw new Error("Opening-balance date must be a real ISO date.");

  const next: LedgerWorkspaceData = {
    ...workspace,
    accounts: [...workspace.accounts, account],
  };
  if (amountMinor === 0) return next;

  const quote: ExchangeRateQuote = rate ?? {
    id: "identity-" + entryId,
    baseCurrencyCode: account.currencyCode,
    quoteCurrencyCode: workspace.ledgerCurrencyCode,
    rateNumerator: 1,
    rateDenominator: 1,
    effectiveAt: date,
    source: "identity",
  };

  if (quote.baseCurrencyCode !== account.currencyCode ||
      quote.quoteCurrencyCode !== workspace.ledgerCurrencyCode ||
      quote.effectiveAt > date) {
    throw new Error("Opening-balance exchange rate does not match the account and ledger currencies.");
  }
  const functionalAmount = convertMinorUnits(
    amountMinor,
    account.currencyCode,
    workspace.ledgerCurrencyCode,
    quote.rateNumerator,
    quote.rateDenominator,
  );
  const equityAccount = workspace.accounts.find((item) => item.id === "system-opening-equity");
  if (!equityAccount) throw new Error("Opening balance equity account is missing.");

  const accountPosting = account.accountType === "asset"
    ? { accountId: account.id, amountMinor, functionalAmountMinor: functionalAmount }
    : { accountId: account.id, amountMinor: -amountMinor, functionalAmountMinor: -functionalAmount };
  const equityPosting = account.accountType === "asset"
    ? { accountId: equityAccount.id, amountMinor: -functionalAmount, functionalAmountMinor: -functionalAmount }
    : { accountId: equityAccount.id, amountMinor: functionalAmount, functionalAmountMinor: functionalAmount };

  const entry: JournalEntry = {
    id: entryId,
    date,
    description: "Opening balance · " + account.name,
    entryType: "opening_balance",
    functionalCurrencyCode: workspace.ledgerCurrencyCode,
    postings: [accountPosting, equityPosting],
    status: "posted",
    exchangeRateQuoteIds: quote.source === "identity" ? [] : [quote.id],
  };
  const accounts = new Map([...next.accounts].map((item) => [item.id, item]));
  validateJournalEntry(entry, accounts);

  return {
    ...next,
    entries: [...next.entries, entry],
    exchangeRates: quote.source === "identity"
      ? next.exchangeRates
      : [...next.exchangeRates.filter((item) => item.id !== quote.id), quote],
  };
}

export function addJournalEntry(
  workspace: LedgerWorkspaceData,
  entry: JournalEntry,
  ratesToStore: ExchangeRateQuote[] = [],
): LedgerWorkspaceData {
  if (workspace.entries.some((item) => item.id === entry.id)) {
    throw new Error("A journal entry with this ID already exists.");
  }
  if (entry.functionalCurrencyCode !== workspace.ledgerCurrencyCode) {
    throw new Error("Journal entries must use the workspace ledger currency.");
  }
  const accounts = new Map(workspace.accounts.map((item) => [item.id, item]));
  validateJournalEntry(entry, accounts);
  const exchangeRates = [...workspace.exchangeRates];
  for (const rate of ratesToStore) {
    const existing = exchangeRates.find((item) => item.id === rate.id);
    if (existing && JSON.stringify(existing) !== JSON.stringify(rate)) {
      throw new Error("An exchange-rate ID already exists with different data.");
    }
    if (!existing) exchangeRates.push(rate);
  }
  for (const quoteId of entry.exchangeRateQuoteIds ?? []) {
    if (!exchangeRates.some((item) => item.id === quoteId)) {
      throw new Error("A journal entry references an exchange rate that is not stored.");
    }
  }
  return { ...workspace, entries: [...workspace.entries, entry], exchangeRates };
}

export function recordReconciliation(
  workspace: LedgerWorkspaceData,
  input: {
    id: string;
    accountId: string;
    statementDate: string;
    statementBalanceMinor: number;
    note: string;
    createdAt: string;
  },
): LedgerWorkspaceData {
  const account = workspace.accounts.find((item) => item.id === input.accountId);
  if (!account) throw new Error("Choose an account that exists in this workspace.");
  if (!account.active) throw new Error("Inactive accounts cannot be reconciled.");
  if (!isDate(input.statementDate)) throw new Error("Statement date must be a real ISO date.");
  if (!isSafeInteger(input.statementBalanceMinor)) throw new Error("Statement balance must be a safe integer.");
  if (input.note.length > 500) throw new Error("Reconciliation note is too long.");

  const entriesAtStatementDate = workspace.entries.filter((entry) => entry.date <= input.statementDate);
  const recordedBalanceMinor = calculateAccountBalanceMinor(account, entriesAtStatementDate);
  const differenceMinor = input.statementBalanceMinor - recordedBalanceMinor;
  const snapshot: ReconciliationSnapshot = {
    ...input,
    recordedBalanceMinor,
    differenceMinor,
  };
  return {
    ...workspace,
    accounts: workspace.accounts.map((item) => item.id === account.id
      ? { ...item, reconciliationRequired: differenceMinor !== 0 }
      : item),
    reconciliations: [...workspace.reconciliations, snapshot],
  };
}

export function deactivateAccount(
  workspace: LedgerWorkspaceData,
  accountId: string,
): LedgerWorkspaceData {
  const account = workspace.accounts.find((item) => item.id === accountId);
  if (!account) throw new Error("Account not found.");
  if (accountId.startsWith("system-") || accountId.startsWith("legacy-")) {
    throw new Error("System and imported accounts cannot be deactivated here.");
  }
  return {
    ...workspace,
    accounts: workspace.accounts.map((item) => item.id === accountId
      ? { ...item, active: false }
      : item),
  };
}

export function migrateLegacyWorkspaceToLedger(
  legacyWorkspace: WorkspaceData,
  migratedAt = new Date().toISOString(),
): LedgerWorkspaceData {
  const backup = makeBackup(legacyWorkspace, migratedAt);
  const migrated = migrateWorkspaceV1BackupToV2(backup, migratedAt);
  if (!migrated) throw new Error("The existing workspace could not be validated for migration.");

  const functionalCurrency = migrated.ledgerCurrencyCode;
  const systemAccounts: LedgerAccount[] = [
    {
      id: "system-opening-equity",
      name: "Opening balance equity",
      currencyCode: functionalCurrency,
      accountType: "equity",
      active: true,
      reconciliationRequired: false,
    },
    {
      id: "system-fx-adjustment",
      name: "Foreign exchange adjustment",
      currencyCode: functionalCurrency,
      accountType: "expense",
      active: true,
      reconciliationRequired: false,
    },
  ];

  return {
    schemaVersion: 2,
    ledgerCurrencyCode: migrated.ledgerCurrencyCode,
    displayCurrencyCode: migrated.displayCurrencyCode,
    accounts: [...migrated.accounts, ...systemAccounts],
    entries: migrated.entries,
    exchangeRates: [],
    reconciliations: [],
    budgets: migrated.budgets,
    goals: migrated.goals,
    migration: migrated.migration,
  };
}

export function accountBalance(
  workspace: LedgerWorkspaceData,
  accountId: string,
): number {
  const account = workspace.accounts.find((item) => item.id === accountId);
  if (!account) throw new Error("Account not found.");
  return calculateAccountBalanceMinor(account, workspace.entries);
}

export function functionalValue(
  amountMinor: number,
  currencyCode: CurrencyCode,
  functionalCurrencyCode: CurrencyCode,
  rate: ExchangeRateQuote,
): number {
  return convertMinorUnits(
    amountMinor,
    currencyCode,
    functionalCurrencyCode,
    rate.rateNumerator,
    rate.rateDenominator,
  );
}


export function makeLedgerBackup(
  workspace: LedgerWorkspaceData,
  exportedAt = new Date().toISOString(),
) {
  const validated = validateLedgerWorkspace(workspace);
  if (!validated) throw new Error("Cannot back up an invalid ledger workspace.");
  return {
    app: "TakaFlow" as const,
    schemaVersion: 2 as const,
    exportedAt,
    data: {
      ...validated,
      accounts: validated.accounts.map((item) => ({ ...item })),
      entries: validated.entries.map((entry) => ({
        ...entry,
        postings: entry.postings.map((posting) => ({ ...posting })),
        exchangeRateQuoteIds: entry.exchangeRateQuoteIds ? [...entry.exchangeRateQuoteIds] : undefined,
        metadata: entry.metadata ? { ...entry.metadata } : undefined,
      })),
      exchangeRates: validated.exchangeRates.map((item) => ({ ...item })),
      reconciliations: validated.reconciliations.map((item) => ({ ...item })),
      budgets: validated.budgets.map((item) => ({ ...item })),
      goals: validated.goals.map((item) => ({ ...item })),
    },
  };
}

export function validateLedgerBackup(value: unknown): LedgerWorkspaceData | null {
  if (
    !isRecord(value) ||
    value.app !== "TakaFlow" ||
    value.schemaVersion !== 2 ||
    typeof value.exportedAt !== "string" ||
    !Number.isFinite(Date.parse(value.exportedAt))
  ) return null;
  return validateLedgerWorkspace(value.data);
}


/**
 * Copies a v1 BDT workspace into an existing BDT ledger without replacing
 * accounts or entries the user has already created. Original v1 data remains
 * untouched in its own IndexedDB object store.
 */
export function importLegacyWorkspaceIntoLedger(
  current: LedgerWorkspaceData,
  legacyWorkspace: WorkspaceData,
  migratedAt = new Date().toISOString(),
): LedgerWorkspaceData {
  if (current.ledgerCurrencyCode !== "BDT") {
    throw new Error("A BDT-only legacy workspace can only be imported into a BDT ledger.");
  }
  if (current.migration) throw new Error("The legacy workspace has already been imported.");
  const migrated = migrateLegacyWorkspaceToLedger(legacyWorkspace, migratedAt);
  const accounts = new Map(current.accounts.map((item) => [item.id, item]));
  for (const account of migrated.accounts) {
    const existing = accounts.get(account.id);
    if (existing && JSON.stringify(existing) !== JSON.stringify(account)) {
      throw new Error("A legacy import account conflicts with an existing account: " + account.id);
    }
    if (!existing) accounts.set(account.id, account);
  }

  const existingEntryIds = new Set(current.entries.map((entry) => entry.id));
  for (const entry of migrated.entries) {
    if (existingEntryIds.has(entry.id)) {
      throw new Error("A legacy import journal ID already exists: " + entry.id);
    }
  }

  const budgetIds = new Set(current.budgets.map((item) => item.id));
  const goalIds = new Set(current.goals.map((item) => item.id));
  return {
    ...current,
    accounts: [...accounts.values()],
    entries: [...current.entries, ...migrated.entries],
    budgets: [
      ...current.budgets,
      ...migrated.budgets.filter((item) => !budgetIds.has(item.id)),
    ],
    goals: [
      ...current.goals,
      ...migrated.goals.filter((item) => !goalIds.has(item.id)),
    ],
    migration: migrated.migration,
  };
}
