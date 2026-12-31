import { describe, expect, it } from "vitest";
import {
  accountBalance,
  createAccountWithOpeningBalance,
  createEmptyLedgerWorkspace,
  importLegacyWorkspaceIntoLedger,
} from "./ledgerWorkspace";
import {
  createLedgerTransaction,
  projectLedgerTransactions,
  reverseLedgerTransaction,
} from "./ledgerTransactions";
import type { LedgerAccount } from "./ledger";

function addAccount(
  workspace = createEmptyLedgerWorkspace("BDT"),
  id = "bank-bdt",
  currencyCode: LedgerAccount["currencyCode"] = "BDT",
) {
  const account: LedgerAccount = {
    id,
    name: id === "bank-bdt" ? "Daily bank" : id,
    currencyCode,
    accountType: "asset",
    active: true,
    reconciliationRequired: true,
  };
  return createAccountWithOpeningBalance(workspace, {
    account,
    amountMinor: currencyCode === "USD" ? 10000 : 100000,
    date: "2026-12-01",
    entryId: "opening-" + id,
    ...(currencyCode === "USD" ? {
      rate: {
        id: "opening-rate-usd-bdt",
        baseCurrencyCode: "USD" as const,
        quoteCurrencyCode: "BDT" as const,
        rateNumerator: 122,
        rateDenominator: 1,
        effectiveAt: "2026-12-01",
        source: "manual",
      },
    } : {}),
  });
}

describe("ledger-backed transactions", () => {
  it("records expenses as expense debits and account credits", () => {
    const initial = addAccount();
    const next = createLedgerTransaction(initial, {
      id: "tx-lunch",
      title: "Lunch",
      category: "Food & groceries",
      date: "2026-12-10",
      direction: "expense",
      amountMinor: 2500,
      currencyCode: "BDT",
      accountId: "bank-bdt",
      note: "",
    });

    expect(accountBalance(next, "bank-bdt")).toBe(97500);
    const transaction = projectLedgerTransactions(next)[0];
    expect(transaction).toMatchObject({
      id: "tx-lunch",
      title: "Lunch",
      direction: "expense",
      amountMinor: 2500,
      currencyCode: "BDT",
      functionalAmountMinor: 2500,
      functionalCurrencyCode: "BDT",
      accountName: "Daily bank",
    });
    const expense = next.accounts.find((item) => item.id.startsWith("category-expense-"));
    expect(expense && accountBalance(next, expense.id)).toBe(2500);
  });

  it("records income as an asset debit and income credit", () => {
    const initial = addAccount();
    const next = createLedgerTransaction(initial, {
      id: "tx-salary",
      title: "Part-time salary",
      category: "Salary",
      date: "2026-12-10",
      direction: "income",
      amountMinor: 50000,
      currencyCode: "BDT",
      accountId: "bank-bdt",
      note: "December",
    });

    expect(accountBalance(next, "bank-bdt")).toBe(150000);
    const income = next.accounts.find((item) => item.id.startsWith("category-income-"));
    expect(income && accountBalance(next, income.id)).toBe(50000);
    expect(projectLedgerTransactions(next)[0].paymentMethod).toBe("Daily bank");
  });

  it("records a foreign-currency transaction using a dated manual rate", () => {
    const initial = addAccount(createEmptyLedgerWorkspace("BDT"), "cash-usd", "USD");
    const next = createLedgerTransaction(initial, {
      id: "tx-usd-food",
      title: "Groceries abroad",
      category: "Food & groceries",
      date: "2026-12-20",
      direction: "expense",
      amountMinor: 1000,
      currencyCode: "USD",
      accountId: "cash-usd",
      note: "",
      exchangeRate: {
        id: "usd-bdt-transaction",
        baseCurrencyCode: "USD",
        quoteCurrencyCode: "BDT",
        rateNumerator: 123,
        rateDenominator: 1,
        effectiveAt: "2026-12-19",
        source: "manual",
      },
    });

    expect(accountBalance(next, "cash-usd")).toBe(9000);
    const view = projectLedgerTransactions(next)[0];
    expect(view.amountMinor).toBe(1000);
    expect(view.currencyCode).toBe("USD");
    expect(view.functionalAmountMinor).toBe(123000);
    expect(view.functionalCurrencyCode).toBe("BDT");
    expect(next.exchangeRates.some((rate) => rate.id === "usd-bdt-transaction")).toBe(true);
  });

  it("rejects a missing or future-dated foreign exchange quote", () => {
    const initial = addAccount(createEmptyLedgerWorkspace("BDT"), "cash-usd", "USD");
    const base = {
      id: "tx-invalid-rate",
      title: "Test",
      category: "Other",
      date: "2026-12-20",
      direction: "expense" as const,
      amountMinor: 100,
      currencyCode: "USD" as const,
      accountId: "cash-usd",
      note: "",
    };
    expect(() => createLedgerTransaction(initial, base)).toThrow(/required/);
    expect(() => createLedgerTransaction(initial, {
      ...base,
      exchangeRate: {
        id: "future-rate",
        baseCurrencyCode: "USD",
        quoteCurrencyCode: "BDT",
        rateNumerator: 123,
        rateDenominator: 1,
        effectiveAt: "2026-12-21",
        source: "manual",
      },
    })).toThrow(/invalid/);
  });

  it("reverses an entry without deleting history or retaining it in the live projection", () => {
    const initial = addAccount();
    const withExpense = createLedgerTransaction(initial, {
      id: "tx-cancelled",
      title: "Wrong entry",
      category: "Shopping",
      date: "2026-12-10",
      direction: "expense",
      amountMinor: 1200,
      currencyCode: "BDT",
      accountId: "bank-bdt",
      note: "",
    });
    const reversed = reverseLedgerTransaction(
      withExpense,
      "tx-cancelled",
      "Entered by mistake",
      "2026-12-11",
      "reversal-tx-cancelled",
    );

    expect(reversed.entries).toHaveLength(withExpense.entries.length + 1);
    expect(accountBalance(reversed, "bank-bdt")).toBe(100000);
    expect(projectLedgerTransactions(reversed)).toHaveLength(0);
    expect(reversed.entries.find((entry) => entry.id === "reversal-tx-cancelled")?.metadata?.reversalOf).toBe("transaction-tx-cancelled");
  });

  it("supports correction by reversing the previous version and posting a replacement", () => {
    const initial = addAccount();
    const original = createLedgerTransaction(initial, {
      id: "tx-editable",
      title: "Tea",
      category: "Food & groceries",
      date: "2026-12-10",
      direction: "expense",
      amountMinor: 500,
      currencyCode: "BDT",
      accountId: "bank-bdt",
      note: "",
    });
    const reversed = reverseLedgerTransaction(
      original,
      "tx-editable",
      "Correcting amount and description",
      "2026-12-11",
      "reversal-tx-editable",
    );
    const replacement = createLedgerTransaction(reversed, {
      id: "tx-editable",
      entryId: "transaction-tx-editable-v2",
      title: "Lunch",
      category: "Food & groceries",
      date: "2026-12-10",
      direction: "expense",
      amountMinor: 700,
      currencyCode: "BDT",
      accountId: "bank-bdt",
      note: "Corrected",
    });

    expect(accountBalance(replacement, "bank-bdt")).toBe(99300);
    expect(projectLedgerTransactions(replacement)).toHaveLength(1);
    expect(projectLedgerTransactions(replacement)[0]).toMatchObject({
      title: "Lunch",
      amountMinor: 700,
      note: "Corrected",
      ledgerEntryId: "transaction-tx-editable-v2",
    });
  });

  it("records spending through a liability account as an increase in the amount owed", () => {
    const initial = createEmptyLedgerWorkspace("BDT");
    const liability: LedgerAccount = {
      id: "credit-card",
      name: "Credit card",
      currencyCode: "BDT",
      accountType: "liability",
      active: true,
      reconciliationRequired: false,
    };
    const next = createLedgerTransaction({
      ...initial,
      accounts: [...initial.accounts, liability],
    }, {
      id: "tx-card-lunch",
      title: "Lunch on card",
      category: "Food & groceries",
      date: "2026-12-10",
      direction: "expense",
      amountMinor: 1250,
      currencyCode: "BDT",
      accountId: "credit-card",
      note: "",
    });
    expect(accountBalance(next, "credit-card")).toBe(1250);
    expect(projectLedgerTransactions(next)[0].accountName).toBe("Credit card");
  });

  it("rejects a foreign transaction that rounds to zero in the functional currency", () => {
    const initial = {
      ...createEmptyLedgerWorkspace("BDT"),
      accounts: [
        ...createEmptyLedgerWorkspace("BDT").accounts,
        {
          id: "cash-usd",
          name: "USD cash",
          currencyCode: "USD" as const,
          accountType: "asset" as const,
          active: true,
          reconciliationRequired: false,
        },
      ],
    };
    expect(() => createLedgerTransaction(initial, {
      id: "tiny-usd",
      title: "Tiny amount",
      category: "Other",
      date: "2026-12-20",
      direction: "expense",
      amountMinor: 1,
      currencyCode: "USD",
      accountId: "cash-usd",
      note: "",
      exchangeRate: {
        id: "near-zero-rate",
        baseCurrencyCode: "USD",
        quoteCurrencyCode: "BDT",
        rateNumerator: 1,
        rateDenominator: 1000000,
        effectiveAt: "2026-12-20",
        source: "manual",
      },
    })).toThrow(/too small/);
  });

  it("merges legacy BDT transactions into an existing ledger without replacing user accounts", () => {
    const current = addAccount();
    const legacy = {
      schemaVersion: 1 as const,
      transactions: [{
        id: "old-lunch",
        title: "Old lunch",
        category: "Food & groceries",
        date: "2026-12-02",
        direction: "expense" as const,
        amountPoisha: 900,
        paymentMethod: "Cash",
        note: "",
      }],
      budgets: [],
      goals: [],
    };
    const imported = importLegacyWorkspaceIntoLedger(current, legacy, "2026-12-31T12:00:00.000Z");

    expect(imported.accounts.some((account) => account.id === "bank-bdt")).toBe(true);
    expect(imported.accounts.some((account) => account.id === "legacy-unreconciled-bdt")).toBe(true);
    expect(imported.migration?.reconciliationRequired).toBe(true);
    expect(imported.entries).toHaveLength(current.entries.length + 1);
    expect(projectLedgerTransactions(imported)).toMatchObject([
      { id: "old-lunch", title: "Old lunch", amountMinor: 900, paymentMethod: "Cash" },
    ]);
    expect(current.entries).toHaveLength(1);
  });

  it("rejects importing a BDT-only legacy workspace into a non-BDT ledger", () => {
    expect(() => importLegacyWorkspaceIntoLedger(createEmptyLedgerWorkspace("USD"), {
      schemaVersion: 1,
      transactions: [],
      budgets: [],
      goals: [],
    })).toThrow(/BDT ledger/);
  });

  it("can reverse successive corrections without selecting an already reversed version", () => {
    const initial = addAccount();
    const first = createLedgerTransaction(initial, {
      id: "tx-multiple-edits",
      title: "Original",
      category: "Food & groceries",
      date: "2026-12-10",
      direction: "expense",
      amountMinor: 500,
      currencyCode: "BDT",
      accountId: "bank-bdt",
      note: "",
    });
    const firstReversed = reverseLedgerTransaction(first, "tx-multiple-edits", "First correction", "2026-12-11", "reverse-first");
    const second = createLedgerTransaction(firstReversed, {
      id: "tx-multiple-edits",
      entryId: "transaction-second-version",
      title: "Second version",
      category: "Food & groceries",
      date: "2026-12-10",
      direction: "expense",
      amountMinor: 700,
      currencyCode: "BDT",
      accountId: "bank-bdt",
      note: "",
    });
    const secondReversed = reverseLedgerTransaction(second, "tx-multiple-edits", "Second correction", "2026-12-12", "reverse-second");

    expect(secondReversed.entries.find((entry) => entry.id === "reverse-second")?.metadata?.reversalOf).toBe("transaction-second-version");
    expect(projectLedgerTransactions(secondReversed)).toHaveLength(0);
    expect(accountBalance(secondReversed, "bank-bdt")).toBe(100000);
  });

  it("projects existing imported v1 entries without creating duplicate records", () => {
    const initial = addAccount();
    const importedAccount: LedgerAccount = {
      id: "legacy-unreconciled-bdt",
      name: "Imported balance (unreconciled)",
      currencyCode: "BDT",
      accountType: "asset",
      active: true,
      reconciliationRequired: true,
    };
    const category: LedgerAccount = {
      id: "legacy-expense-food",
      name: "Food & groceries",
      currencyCode: "BDT",
      accountType: "expense",
      active: true,
      reconciliationRequired: false,
    };
    const imported = {
      ...initial,
      accounts: [...initial.accounts, importedAccount, category],
      entries: [...initial.entries, {
        id: "legacy-entry-old-tx",
        date: "2026-12-02",
        description: "Old lunch",
        entryType: "transaction" as const,
        functionalCurrencyCode: "BDT" as const,
        postings: [
          { accountId: category.id, amountMinor: 900, functionalAmountMinor: 900 },
          { accountId: importedAccount.id, amountMinor: -900, functionalAmountMinor: -900 },
        ],
        status: "posted" as const,
        metadata: {
          legacyTransactionId: "old-tx",
          category: "Food & groceries",
          direction: "expense",
          paymentMethod: "Cash",
          note: "",
        },
      }],
    };

    expect(projectLedgerTransactions(imported)).toHaveLength(1);
    expect(projectLedgerTransactions(imported)[0]).toMatchObject({
      id: "old-tx",
      title: "Old lunch",
      amountMinor: 900,
      currencyCode: "BDT",
      paymentMethod: "Cash",
    });
  });
});
