import {
  convertMinorUnits,
  type CurrencyCode,
} from "../lib/currency";
import type { Transaction } from "./model";
import {
  addJournalEntry,
  type LedgerWorkspaceData,
} from "./ledgerWorkspace";
import type {
  ExchangeRateQuote,
  JournalEntry,
  LedgerAccount,
} from "./ledger";

export type LedgerTransactionInput = {
  id: string;
  title: string;
  category: string;
  date: string;
  direction: "income" | "expense";
  amountMinor: number;
  currencyCode: CurrencyCode;
  accountId: string;
  note: string;
  exchangeRate?: ExchangeRateQuote;
  entryId?: string;
};

export type LedgerTransactionView = Transaction & {
  amountMinor: number;
  currencyCode: CurrencyCode;
  functionalAmountMinor: number;
  functionalCurrencyCode: CurrencyCode;
  accountId: string;
  accountName: string;
  ledgerEntryId: string;
};

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function categoryAccountId(direction: "income" | "expense", category: string): string {
  let hash = 2166136261;
  for (const character of category) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return "category-" + direction + "-" + (hash >>> 0).toString(16).padStart(8, "0");
}

function ensureCategoryAccount(
  workspace: LedgerWorkspaceData,
  direction: "income" | "expense",
  category: string,
): { workspace: LedgerWorkspaceData; account: LedgerAccount } {
  const id = categoryAccountId(direction, category);
  const existing = workspace.accounts.find((account) => account.id === id);
  if (existing) {
    if (existing.accountType !== direction || existing.currencyCode !== workspace.ledgerCurrencyCode || existing.name !== category) {
      throw new Error("The category account conflicts with the workspace ledger.");
    }
    if (!existing.active) throw new Error("This category account is archived.");
    return { workspace, account: existing };
  }

  const account: LedgerAccount = {
    id,
    name: category,
    currencyCode: workspace.ledgerCurrencyCode,
    accountType: direction,
    active: true,
    reconciliationRequired: false,
  };
  return {
    workspace: { ...workspace, accounts: [...workspace.accounts, account] },
    account,
  };
}

export function createLedgerTransaction(
  workspace: LedgerWorkspaceData,
  input: LedgerTransactionInput,
): LedgerWorkspaceData {
  if (!input.id.trim() || !input.title.trim() || input.title.length > 120) {
    throw new Error("Transaction ID and description are required.");
  }
  if (!input.category.trim() || input.category.length > 80) {
    throw new Error("Choose a valid transaction category.");
  }
  if (!isDate(input.date)) throw new Error("Transaction date must be a real ISO date.");
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new Error("Transaction amount must be a positive safe integer.");
  }
  if (typeof input.note !== "string" || input.note.length > 500) {
    throw new Error("Transaction note must be a string of at most 500 characters.");
  }

  const account = workspace.accounts.find((item) => item.id === input.accountId);
  if (!account || !["asset", "liability"].includes(account.accountType)) {
    throw new Error("Choose an asset or liability account for the transaction.");
  }
  if (!account.active) throw new Error("Archived accounts cannot be used for new transactions.");
  if (account.currencyCode !== input.currencyCode) {
    throw new Error("Transaction currency must match the selected account currency.");
  }

  let quote = input.exchangeRate;
  if (account.currencyCode === workspace.ledgerCurrencyCode) {
    if (quote && (
      quote.baseCurrencyCode !== account.currencyCode ||
      quote.quoteCurrencyCode !== workspace.ledgerCurrencyCode
    )) {
      throw new Error("The exchange rate does not match the account and ledger currencies.");
    }
    quote = undefined;
  } else {
    if (!quote) throw new Error("A dated exchange rate is required for a foreign-currency transaction.");
    if (
      quote.baseCurrencyCode !== account.currencyCode ||
      quote.quoteCurrencyCode !== workspace.ledgerCurrencyCode ||
      !Number.isSafeInteger(quote.rateNumerator) ||
      !Number.isSafeInteger(quote.rateDenominator) ||
      quote.rateNumerator <= 0 ||
      quote.rateDenominator <= 0 ||
      !isDate(quote.effectiveAt.slice(0, 10)) ||
      quote.effectiveAt.slice(0, 10) > input.date ||
      !quote.id.trim() ||
      !quote.source.trim()
    ) {
      throw new Error("The exchange-rate quote is invalid for this account or transaction date.");
    }
  }

  const functionalAmountMinor = quote
    ? convertMinorUnits(
        input.amountMinor,
        account.currencyCode,
        workspace.ledgerCurrencyCode,
        quote.rateNumerator,
        quote.rateDenominator,
      )
    : input.amountMinor;
  if (functionalAmountMinor <= 0) {
    throw new Error("The transaction is too small to represent in the workspace ledger currency.");
  }

  const categoryResult = ensureCategoryAccount(workspace, input.direction, input.category);
  const categoryAccount = categoryResult.account;
  const assetPosting = input.direction === "income"
    ? { accountId: account.id, amountMinor: input.amountMinor, functionalAmountMinor }
    : { accountId: account.id, amountMinor: -input.amountMinor, functionalAmountMinor: -functionalAmountMinor };
  const categoryPosting = input.direction === "income"
    ? { accountId: categoryAccount.id, amountMinor: -functionalAmountMinor, functionalAmountMinor: -functionalAmountMinor }
    : { accountId: categoryAccount.id, amountMinor: functionalAmountMinor, functionalAmountMinor };

  const entry: JournalEntry = {
    id: input.entryId ?? "transaction-" + input.id,
    date: input.date,
    description: input.title.trim(),
    entryType: "transaction",
    functionalCurrencyCode: workspace.ledgerCurrencyCode,
    postings: [assetPosting, categoryPosting],
    status: "posted",
    exchangeRateQuoteIds: quote ? [quote.id] : [],
    metadata: {
      transactionId: input.id,
      direction: input.direction,
      category: input.category,
      note: input.note,
      accountId: account.id,
      accountName: account.name,
      currencyCode: account.currencyCode,
      amountMinor: String(input.amountMinor),
      functionalAmountMinor: String(functionalAmountMinor),
    },
  };

  const next = addJournalEntry(categoryResult.workspace, entry, quote ? [quote] : []);
  return next;
}

export function reverseLedgerTransaction(
  workspace: LedgerWorkspaceData,
  transactionId: string,
  reason: string,
  reversalDate: string,
  reversalEntryId: string,
): LedgerWorkspaceData {
  const reversedIds = new Set(
    workspace.entries
      .map((entry) => entry.metadata?.reversalOf)
      .filter((value): value is string => Boolean(value)),
  );
  const original = [...workspace.entries].reverse().find((entry) =>
    entry.entryType === "transaction" &&
    !reversedIds.has(entry.id) &&
    (entry.metadata?.transactionId === transactionId ||
      entry.metadata?.legacyTransactionId === transactionId),
  );
  if (!original) throw new Error("The transaction could not be found in the ledger.");

  const alreadyReversed = workspace.entries.some((entry) =>
    entry.metadata?.reversalOf === original.id,
  );
  if (alreadyReversed) throw new Error("This transaction has already been reversed.");
  if (!isDate(reversalDate)) throw new Error("Reversal date must be a real ISO date.");
  if (!reason.trim() || reason.length > 160) throw new Error("A short correction reason is required.");
  if (!reversalEntryId.trim()) throw new Error("A reversal entry ID is required.");

  const reversal: JournalEntry = {
    id: reversalEntryId,
    date: reversalDate,
    description: "Reversal · " + original.description,
    entryType: "adjustment",
    functionalCurrencyCode: original.functionalCurrencyCode,
    postings: original.postings.map((posting) => ({
      accountId: posting.accountId,
      amountMinor: -posting.amountMinor,
      functionalAmountMinor: -posting.functionalAmountMinor,
    })),
    status: "posted",
    exchangeRateQuoteIds: original.exchangeRateQuoteIds ? [...original.exchangeRateQuoteIds] : [],
    metadata: {
      reversalOf: original.id,
      transactionId,
      reversalReason: reason.trim(),
    },
  };

  return addJournalEntry(workspace, reversal);
}

export function projectLedgerTransactions(
  workspace: LedgerWorkspaceData,
): LedgerTransactionView[] {
  const reversedIds = new Set(
    workspace.entries
      .map((entry) => entry.metadata?.reversalOf)
      .filter((value): value is string => Boolean(value)),
  );
  const accounts = new Map(workspace.accounts.map((account) => [account.id, account]));

  return workspace.entries
    .filter((entry) =>
      entry.entryType === "transaction" &&
      (Boolean(entry.metadata?.transactionId) || Boolean(entry.metadata?.legacyTransactionId)) &&
      !reversedIds.has(entry.id),
    )
    .map((entry) => {
      const metadata = entry.metadata ?? {};
      const transactionId = metadata.transactionId ?? metadata.legacyTransactionId ?? entry.id;
      const accountPosting = entry.postings.find((posting) => {
        const account = accounts.get(posting.accountId);
        return account?.accountType === "asset" || account?.accountType === "liability" || posting.accountId === "legacy-unreconciled-bdt";
      });
      if (!accountPosting) return null;

      const account = accounts.get(accountPosting.accountId);
      const amountMinor = Math.abs(accountPosting.amountMinor);
      const functionalAmountMinor = Math.abs(accountPosting.functionalAmountMinor);
      const direction = metadata.direction === "income" ? "income" : "expense";
      const currencyCode = (metadata.currencyCode ?? account?.currencyCode ?? entry.functionalCurrencyCode) as CurrencyCode;

      return {
        id: transactionId,
        title: entry.description,
        category: metadata.category ?? accountPosting.accountId,
        date: entry.date,
        direction,
        amountPoisha: functionalAmountMinor,
        paymentMethod: metadata.paymentMethod ?? metadata.accountName ?? account?.name ?? "Account",
        note: metadata.note ?? "",
        amountMinor,
        currencyCode,
        functionalAmountMinor,
        functionalCurrencyCode: entry.functionalCurrencyCode,
        accountId: accountPosting.accountId,
        accountName: metadata.accountName ?? account?.name ?? "Imported account",
        ledgerEntryId: entry.id,
      };
    })
    .filter((item): item is LedgerTransactionView => item !== null)
    .sort((a, b) => b.date.localeCompare(a.date) || b.ledgerEntryId.localeCompare(a.ledgerEntryId));
}
