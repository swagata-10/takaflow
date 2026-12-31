import { describe, expect, it } from "vitest";
import {
  calculateAccountBalanceMinor,
  createTransferEntry,
  validateJournalEntry,
  type ExchangeRateQuote,
  type LedgerAccount,
  type JournalEntry,
} from "./ledger";

const cashUsd: LedgerAccount = {
  id: "cash-usd", name: "USD cash", currencyCode: "USD", accountType: "asset",
  active: true, reconciliationRequired: false,
};
const walletEur: LedgerAccount = {
  id: "wallet-eur", name: "EUR wallet", currencyCode: "EUR", accountType: "asset",
  active: true, reconciliationRequired: false,
};
const fxExpense: LedgerAccount = {
  id: "fx-adjustment", name: "FX adjustment", currencyCode: "BDT", accountType: "expense",
  active: true, reconciliationRequired: false,
};
const usdToBdt: ExchangeRateQuote = {
  id: "rate-usd-bdt", baseCurrencyCode: "USD", quoteCurrencyCode: "BDT",
  rateNumerator: 122, rateDenominator: 1, effectiveAt: "2026-12-30", source: "manual",
};
const eurToBdt: ExchangeRateQuote = {
  id: "rate-eur-bdt", baseCurrencyCode: "EUR", quoteCurrencyCode: "BDT",
  rateNumerator: 135, rateDenominator: 1, effectiveAt: "2026-12-30", source: "manual",
};

describe("multi-currency ledger", () => {
  it("creates a balanced cross-currency transfer with an explicit FX difference", () => {
    const entry = createTransferEntry({
      id: "transfer-1",
      date: "2026-12-31",
      description: "Move USD into EUR wallet",
      functionalCurrencyCode: "BDT",
      sourceAccount: cashUsd,
      destinationAccount: walletEur,
      sourceAmountMinor: 10000,
      destinationAmountMinor: 9000,
      sourceRate: usdToBdt,
      destinationRate: eurToBdt,
      fxAdjustmentAccount: fxExpense,
    });

    expect(entry.postings).toEqual([
      { accountId: "cash-usd", amountMinor: -10000, functionalAmountMinor: -1220000 },
      { accountId: "wallet-eur", amountMinor: 9000, functionalAmountMinor: 1215000 },
      { accountId: "fx-adjustment", amountMinor: 5000, functionalAmountMinor: 5000 },
    ]);
    expect(entry.postings.reduce((sum, item) => sum + item.functionalAmountMinor, 0)).toBe(0);
    expect(entry.exchangeRateQuoteIds).toEqual(["rate-usd-bdt", "rate-eur-bdt"]);
  });

  it("creates a two-line transfer when both sides have equal functional value", () => {
    const entry = createTransferEntry({
      id: "transfer-2",
      date: "2026-12-31",
      description: "Move between BDT accounts",
      functionalCurrencyCode: "BDT",
      sourceAccount: { ...cashUsd, currencyCode: "BDT" },
      destinationAccount: { ...walletEur, currencyCode: "BDT" },
      sourceAmountMinor: 25000,
      destinationAmountMinor: 25000,
      sourceRate: { ...usdToBdt, baseCurrencyCode: "BDT", rateNumerator: 1 },
      destinationRate: { ...eurToBdt, baseCurrencyCode: "BDT", rateNumerator: 1 },
      fxAdjustmentAccount: fxExpense,
    });
    expect(entry.postings).toHaveLength(2);
  });

  it("rejects unbalanced journal entries and missing accounts", () => {
    const entry: JournalEntry = {
      id: "bad-entry", date: "2026-12-31", description: "Unbalanced",
      entryType: "transaction", functionalCurrencyCode: "BDT", status: "posted",
      postings: [
        { accountId: "cash-usd", amountMinor: 100, functionalAmountMinor: 100 },
        { accountId: "fx-adjustment", amountMinor: -90, functionalAmountMinor: -90 },
      ],
    };
    expect(() => validateJournalEntry(entry, new Map([
      [cashUsd.id, cashUsd], [fxExpense.id, fxExpense],
    ]))).toThrow(/not balanced/);

    const missing = { ...entry, postings: [
      { accountId: "missing", amountMinor: 100, functionalAmountMinor: 100 },
      { accountId: "fx-adjustment", amountMinor: -100, functionalAmountMinor: -100 },
    ] };
    expect(() => validateJournalEntry(missing, new Map([[fxExpense.id, fxExpense]]))).toThrow(/unknown account/);
  });

  it("rejects future-dated exchange-rate quotes", () => {
    expect(() => createTransferEntry({
      id: "transfer-future", date: "2026-12-30", description: "Future quote",
      functionalCurrencyCode: "BDT", sourceAccount: cashUsd, destinationAccount: walletEur,
      sourceAmountMinor: 100, destinationAmountMinor: 100,
      sourceRate: { ...usdToBdt, effectiveAt: "2026-12-31" },
      destinationRate: eurToBdt, fxAdjustmentAccount: fxExpense,
    })).toThrow(/on or before/);
  });

  it("returns balances using each account type's normal balance side", () => {
    const entry: JournalEntry = {
      id: "income-1", date: "2026-12-31", description: "Cash income",
      entryType: "transaction", functionalCurrencyCode: "BDT", status: "posted",
      postings: [
        { accountId: "cash-usd", amountMinor: 12500, functionalAmountMinor: 12500 },
        { accountId: "fx-adjustment", amountMinor: -12500, functionalAmountMinor: -12500 },
      ],
    };
    expect(calculateAccountBalanceMinor(cashUsd, [entry])).toBe(12500);
    const incomeAccount = { ...fxExpense, accountType: "income" as const };
    expect(calculateAccountBalanceMinor(incomeAccount, [entry])).toBe(12500);
  });
});
