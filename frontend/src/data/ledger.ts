import {
  convertMinorUnits,
  getCurrencyMetadata,
  type CurrencyCode,
} from "../lib/currency";

export type AccountType = "asset" | "liability" | "equity" | "income" | "expense";
export type LedgerEntryType = "transaction" | "transfer" | "opening_balance" | "adjustment";

export type LedgerAccount = {
  id: string;
  name: string;
  currencyCode: CurrencyCode;
  accountType: AccountType;
  active: boolean;
  reconciliationRequired: boolean;
};

export type ExchangeRateQuote = {
  id: string;
  baseCurrencyCode: CurrencyCode;
  quoteCurrencyCode: CurrencyCode;
  rateNumerator: number;
  rateDenominator: number;
  effectiveAt: string;
  source: string;
};

export type LedgerPosting = {
  accountId: string;
  // Signed debit convention: debits are positive and credits are negative.
  amountMinor: number;
  // Same posting valued in the journal's functional currency.
  functionalAmountMinor: number;
};

export type JournalEntry = {
  id: string;
  date: string;
  description: string;
  entryType: LedgerEntryType;
  functionalCurrencyCode: CurrencyCode;
  postings: LedgerPosting[];
  status: "posted";
  exchangeRateQuoteIds?: string[];
  metadata?: Record<string, string>;
};

function isSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function assertExchangeRateQuote(
  quote: ExchangeRateQuote,
  expectedBase: CurrencyCode,
  expectedQuote: CurrencyCode,
  transactionDate: string,
): void {
  getCurrencyMetadata(quote.baseCurrencyCode);
  getCurrencyMetadata(quote.quoteCurrencyCode);
  if (quote.baseCurrencyCode !== expectedBase || quote.quoteCurrencyCode !== expectedQuote) {
    throw new Error("Exchange-rate quote currencies do not match the transfer accounts.");
  }
  if (
    !Number.isSafeInteger(quote.rateNumerator) ||
    !Number.isSafeInteger(quote.rateDenominator) ||
    quote.rateNumerator <= 0 ||
    quote.rateDenominator <= 0
  ) {
    throw new Error("Exchange-rate quotes must contain a positive rational rate.");
  }
  if (!isIsoDate(quote.effectiveAt.slice(0, 10)) || quote.effectiveAt.slice(0, 10) > transactionDate) {
    throw new Error("The exchange-rate quote must be valid on or before the transfer date.");
  }
  if (!quote.id.trim() || !quote.source.trim()) {
    throw new Error("Exchange-rate quotes require an ID and a source.");
  }
}

export function validateJournalEntry(
  entry: JournalEntry,
  accounts: ReadonlyMap<string, LedgerAccount>,
): void {
  if (!entry.id.trim() || !entry.description.trim()) {
    throw new Error("Journal entries require an ID and description.");
  }
  if (!isIsoDate(entry.date)) throw new Error("Journal entry date must be a real ISO date.");
  getCurrencyMetadata(entry.functionalCurrencyCode);
  if (entry.status !== "posted") throw new Error("Only posted journal entries can be validated.");
  if (entry.postings.length < 2) throw new Error("A journal entry requires at least two postings.");

  let functionalTotal = 0n;
  for (const posting of entry.postings) {
    const account = accounts.get(posting.accountId);
    if (!account) throw new Error("Journal entry references an unknown account: " + posting.accountId);
    getCurrencyMetadata(account.currencyCode);
    if (!isSafeInteger(posting.amountMinor) || posting.amountMinor === 0) {
      throw new Error("Posting amounts must be non-zero safe integers.");
    }
    if (!isSafeInteger(posting.functionalAmountMinor)) {
      throw new Error("Functional posting amounts must be safe integers.");
    }
    functionalTotal += BigInt(posting.functionalAmountMinor);
    if (
      functionalTotal > BigInt(Number.MAX_SAFE_INTEGER) ||
      functionalTotal < BigInt(Number.MIN_SAFE_INTEGER)
    ) {
      throw new RangeError("Journal functional total exceeds the safe integer range.");
    }
  }
  if (functionalTotal !== 0n) {
    throw new Error("Journal entry is not balanced in its functional currency.");
  }
}

export function createTransferEntry(input: {
  id: string;
  date: string;
  description: string;
  functionalCurrencyCode: CurrencyCode;
  sourceAccount: LedgerAccount;
  destinationAccount: LedgerAccount;
  sourceAmountMinor: number;
  destinationAmountMinor: number;
  sourceRate: ExchangeRateQuote;
  destinationRate: ExchangeRateQuote;
  fxAdjustmentAccount: LedgerAccount;
}): JournalEntry {
  const {
    id,
    date,
    description,
    functionalCurrencyCode,
    sourceAccount,
    destinationAccount,
    sourceAmountMinor,
    destinationAmountMinor,
    sourceRate,
    destinationRate,
    fxAdjustmentAccount,
  } = input;

  if (!isIsoDate(date)) throw new Error("Transfer date must be a real ISO date.");
  if (sourceAccount.id === destinationAccount.id) {
    throw new Error("A transfer must use two different accounts.");
  }
  if (!sourceAccount.active || !destinationAccount.active || !fxAdjustmentAccount.active) {
    throw new Error("New transfers require active accounts.");
  }
  if (fxAdjustmentAccount.id === sourceAccount.id || fxAdjustmentAccount.id === destinationAccount.id) {
    throw new Error("The FX adjustment account must be separate from both transfer accounts.");
  }
  if (!["asset", "liability"].includes(sourceAccount.accountType) ||
      !["asset", "liability"].includes(destinationAccount.accountType)) {
    throw new Error("Transfers must move value between asset or liability accounts.");
  }
  if (fxAdjustmentAccount.accountType !== "expense" ||
      fxAdjustmentAccount.currencyCode !== functionalCurrencyCode) {
    throw new Error("The FX adjustment account must be an expense account in the functional currency.");
  }
  if (!isSafeInteger(sourceAmountMinor) || sourceAmountMinor <= 0 ||
      !isSafeInteger(destinationAmountMinor) || destinationAmountMinor <= 0) {
    throw new Error("Transfer amounts must be positive safe integers.");
  }
  if (sourceAccount.currencyCode === destinationAccount.currencyCode && sourceAmountMinor !== destinationAmountMinor) {
    throw new Error("Same-currency transfers must use equal amounts; record fees separately.");
  }

  assertExchangeRateQuote(sourceRate, sourceAccount.currencyCode, functionalCurrencyCode, date);
  assertExchangeRateQuote(destinationRate, destinationAccount.currencyCode, functionalCurrencyCode, date);

  const sourceFunctional = convertMinorUnits(
    sourceAmountMinor,
    sourceAccount.currencyCode,
    functionalCurrencyCode,
    sourceRate.rateNumerator,
    sourceRate.rateDenominator,
  );
  const destinationFunctional = convertMinorUnits(
    destinationAmountMinor,
    destinationAccount.currencyCode,
    functionalCurrencyCode,
    destinationRate.rateNumerator,
    destinationRate.rateDenominator,
  );
  const fxAdjustment = sourceFunctional - destinationFunctional;
  if (!Number.isSafeInteger(fxAdjustment)) throw new RangeError("FX adjustment exceeds the safe integer range.");

  const postings: LedgerPosting[] = [
    { accountId: sourceAccount.id, amountMinor: -sourceAmountMinor, functionalAmountMinor: -sourceFunctional },
    { accountId: destinationAccount.id, amountMinor: destinationAmountMinor, functionalAmountMinor: destinationFunctional },
  ];
  if (fxAdjustment !== 0) {
    postings.push({
      accountId: fxAdjustmentAccount.id,
      amountMinor: fxAdjustment,
      functionalAmountMinor: fxAdjustment,
    });
  }

  const entry: JournalEntry = {
    id,
    date,
    description,
    entryType: "transfer",
    functionalCurrencyCode,
    postings,
    status: "posted",
    exchangeRateQuoteIds: [sourceRate.id, destinationRate.id],
  };
  validateJournalEntry(entry, new Map([
    [sourceAccount.id, sourceAccount],
    [destinationAccount.id, destinationAccount],
    [fxAdjustmentAccount.id, fxAdjustmentAccount],
  ]));
  return entry;
}

export function calculateAccountBalanceMinor(
  account: LedgerAccount,
  entries: readonly JournalEntry[],
): number {
  let signedTotal = 0n;
  for (const entry of entries) {
    if (entry.status !== "posted") continue;
    for (const posting of entry.postings) {
      if (posting.accountId === account.id) signedTotal += BigInt(posting.amountMinor);
    }
  }

  const balance = ["asset", "expense"].includes(account.accountType)
    ? signedTotal
    : -signedTotal;
  if (balance > BigInt(Number.MAX_SAFE_INTEGER) || balance < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError("Account balance exceeds the safe integer range.");
  }
  return Number(balance);
}
