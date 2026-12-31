import { describe, expect, it } from "vitest";
import { type LedgerAccount } from "./ledger";
import {
  accountBalance,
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
} from "./ledgerWorkspace";
import { type WorkspaceData } from "./model";

const sampleLegacy: WorkspaceData = {
  schemaVersion: 1,
  transactions: [
    {
      id: "income-1", title: "Allowance", category: "Other income",
      date: "2026-12-01", direction: "income", amountPoisha: 300000,
      paymentMethod: "Bank", note: "Monthly",
    },
    {
      id: "expense-1", title: "Lunch", category: "Food & groceries",
      date: "2026-12-02", direction: "expense", amountPoisha: 12500,
      paymentMethod: "Cash", note: "",
    },
  ],
  budgets: [{ id: "budget-1", category: "Food & groceries", month: "2026-12", limitPoisha: 50000 }],
  goals: [{ id: "goal-1", title: "Emergency fund", targetPoisha: 1000000, savedPoisha: 200000, targetDate: "", createdAt: "2026-12-01" }],
};

describe("ledger workspace", () => {
  it("parses a manual exchange rate as a reduced exact fraction", () => {
    expect(parseRateToRational("122.5000")).toEqual({ numerator: 245, denominator: 2 });
    expect(parseRateToRational("1")).toEqual({ numerator: 1, denominator: 1 });
    expect(parseRateToRational("0")).toBeNull();
    expect(parseRateToRational("1.1234567")).toBeNull();
  });

  it("creates an asset account with a balanced opening-balance journal", () => {
    const initial = createEmptyLedgerWorkspace("BDT");
    const account: LedgerAccount = {
      id: "cash-usd",
      name: "USD cash",
      currencyCode: "USD",
      accountType: "asset",
      active: true,
      reconciliationRequired: true,
    };
    const next = createAccountWithOpeningBalance(initial, {
      account,
      amountMinor: 10000,
      date: "2026-12-31",
      entryId: "opening-usd",
      rate: {
        id: "opening-usd-bdt",
        baseCurrencyCode: "USD",
        quoteCurrencyCode: "BDT",
        rateNumerator: 122,
        rateDenominator: 1,
        effectiveAt: "2026-12-31",
        source: "manual",
      },
    });

    expect(next.entries).toHaveLength(1);
    expect(next.entries[0].postings.reduce((sum, posting) => sum + posting.functionalAmountMinor, 0)).toBe(0);
    expect(accountBalance(next, "cash-usd")).toBe(10000);
    expect(validateLedgerWorkspace(next)).not.toBeNull();
  });

  it("posts liability opening balances with the correct normal-balance sign", () => {
    const initial = createEmptyLedgerWorkspace("BDT");
    const liability: LedgerAccount = {
      id: "credit-card",
      name: "Credit card",
      currencyCode: "BDT",
      accountType: "liability",
      active: true,
      reconciliationRequired: true,
    };
    const next = createAccountWithOpeningBalance(initial, {
      account: liability,
      amountMinor: 250000,
      date: "2026-12-31",
      entryId: "opening-card",
    });

    expect(accountBalance(next, "credit-card")).toBe(250000);
    expect(next.entries[0].postings.reduce((sum, posting) => sum + posting.functionalAmountMinor, 0)).toBe(0);
  });

  it("adds a zero-opening-balance account without inventing a journal entry", () => {
    const initial = createEmptyLedgerWorkspace("BDT");
    const next = createAccountWithOpeningBalance(initial, {
      account: {
        id: "bank-bdt", name: "Bank account", currencyCode: "BDT",
        accountType: "asset", active: true, reconciliationRequired: false,
      },
      amountMinor: 0,
      date: "2026-12-31",
      entryId: "opening-zero",
    });
    expect(next.accounts.some((account) => account.id === "bank-bdt")).toBe(true);
    expect(next.entries).toHaveLength(0);
  });

  it("rejects opening balances without a required foreign exchange quote", () => {
    const initial = createEmptyLedgerWorkspace("BDT");
    expect(() => createAccountWithOpeningBalance(initial, {
      account: {
        id: "cash-usd", name: "USD cash", currencyCode: "USD",
        accountType: "asset", active: true, reconciliationRequired: false,
      },
      amountMinor: 1000,
      date: "2026-12-31",
      entryId: "opening-usd",
      rate: {
        id: "bad-rate", baseCurrencyCode: "EUR", quoteCurrencyCode: "BDT",
        rateNumerator: 122, rateDenominator: 1,
        effectiveAt: "2026-12-31", source: "manual",
      },
    })).toThrow(/does not match/);
  });

  it("records reconciliation differences without silently changing the ledger", () => {
    const initial = createEmptyLedgerWorkspace("BDT");
    const withAccount = createAccountWithOpeningBalance(initial, {
      account: {
        id: "cash", name: "Cash", currencyCode: "BDT",
        accountType: "asset", active: true, reconciliationRequired: true,
      },
      amountMinor: 10000,
      date: "2026-12-30",
      entryId: "opening-cash",
    });
    const reconciled = recordReconciliation(withAccount, {
      id: "reconcile-1", accountId: "cash", statementDate: "2026-12-31",
      statementBalanceMinor: 9000, note: "Short by 10 taka",
      createdAt: "2026-12-31T12:00:00.000Z",
    });

    expect(reconciled.reconciliations[0].differenceMinor).toBe(-1000);
    expect(reconciled.accounts.find((account) => account.id === "cash")?.reconciliationRequired).toBe(true);
    expect(accountBalance(reconciled, "cash")).toBe(10000);
  });

  it("reconciles against the recorded balance as of the statement date", () => {
    const initial = createEmptyLedgerWorkspace("BDT");
    const withAccount = createAccountWithOpeningBalance(initial, {
      account: {
        id: "cash", name: "Cash", currencyCode: "BDT",
        accountType: "asset", active: true, reconciliationRequired: true,
      },
      amountMinor: 10000,
      date: "2026-12-01",
      entryId: "opening-cash",
    });
    const withLaterExpense = addJournalEntry(withAccount, {
      id: "expense-after-statement",
      date: "2026-12-20",
      description: "Later expense",
      entryType: "transaction",
      functionalCurrencyCode: "BDT",
      status: "posted",
      postings: [
        { accountId: "system-fx-adjustment", amountMinor: 2000, functionalAmountMinor: 2000 },
        { accountId: "cash", amountMinor: -2000, functionalAmountMinor: -2000 },
      ],
    });
    const reconciled = recordReconciliation(withLaterExpense, {
      id: "reconcile-mid-month", accountId: "cash", statementDate: "2026-12-15",
      statementBalanceMinor: 10000, note: "Mid-month statement",
      createdAt: "2026-12-31T12:00:00.000Z",
    });

    expect(reconciled.reconciliations[0].recordedBalanceMinor).toBe(10000);
    expect(reconciled.reconciliations[0].differenceMinor).toBe(0);
    expect(accountBalance(reconciled, "cash")).toBe(8000);
  });

  it("deactivates user accounts but protects system accounts", () => {
    const initial = createEmptyLedgerWorkspace("BDT");
    const withAccount = createAccountWithOpeningBalance(initial, {
      account: {
        id: "cash", name: "Cash", currencyCode: "BDT",
        accountType: "asset", active: true, reconciliationRequired: false,
      },
      amountMinor: 0, date: "2026-12-31", entryId: "zero",
    });
    expect(deactivateAccount(withAccount, "cash").accounts.find((account) => account.id === "cash")?.active).toBe(false);
    expect(() => deactivateAccount(withAccount, "system-opening-equity")).toThrow(/System/);
  });

  it("migrates legacy BDT activity while preserving original totals, budgets and goals", () => {
    const migrated = migrateLegacyWorkspaceToLedger(sampleLegacy, "2026-12-31T12:00:00.000Z");
    expect(migrated.entries).toHaveLength(2);
    expect(migrated.budgets[0].limitMinor).toBe(50000);
    expect(migrated.goals[0].savedMinor).toBe(200000);
    expect(migrated.migration?.reconciliationRequired).toBe(true);
    expect(accountBalance(migrated, "legacy-unreconciled-bdt")).toBe(287500);
    expect(validateLedgerWorkspace(migrated)).not.toBeNull();
  });

  it("rejects journal entries using a different functional currency", () => {
    const initial = createEmptyLedgerWorkspace("BDT");
    const wrongCurrencyEntry = {
      id: "wrong-currency",
      date: "2026-12-31",
      description: "Wrong currency",
      entryType: "transaction" as const,
      functionalCurrencyCode: "USD" as const,
      status: "posted" as const,
      postings: [
        { accountId: "system-opening-equity", amountMinor: 100, functionalAmountMinor: 100 },
        { accountId: "system-fx-adjustment", amountMinor: -100, functionalAmountMinor: -100 },
      ],
    };
    expect(() => addJournalEntry(initial, wrongCurrencyEntry)).toThrow(/workspace ledger currency/);
  });

  it("round-trips a versioned ledger backup and rejects malformed data", () => {
    const initial = createEmptyLedgerWorkspace("BDT");
    const backup = makeLedgerBackup(initial, "2026-12-31T12:00:00.000Z");
    expect(validateLedgerBackup(backup)).toEqual(initial);
    expect(validateLedgerBackup({ app: "TakaFlow", schemaVersion: 1, data: initial })).toBeNull();
  });

  it("rejects invalid journal entries in a persisted workspace snapshot", () => {
    const initial = createEmptyLedgerWorkspace("BDT");
    const malformed = {
      ...initial,
      entries: [{
        id: "broken", date: "2026-12-31", description: "Bad",
        entryType: "transaction", functionalCurrencyCode: "BDT", status: "posted",
        postings: [
          { accountId: "system-opening-equity", amountMinor: 100, functionalAmountMinor: 100 },
          { accountId: "system-fx-adjustment", amountMinor: -90, functionalAmountMinor: -90 },
        ],
      }],
    };
    expect(validateLedgerWorkspace(malformed)).toBeNull();
  });
});
