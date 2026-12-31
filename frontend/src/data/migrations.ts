import {
  validateWorkspaceBackup,
  type WorkspaceData,
} from "./model";
import type { JournalEntry, LedgerAccount } from "./ledger";
import type { CurrencyCode } from "../lib/currency";

export type WorkspaceBudgetV2 = {
  id: string;
  category: string;
  month: string;
  limitMinor: number;
  currencyCode: CurrencyCode;
};

export type WorkspaceGoalV2 = {
  id: string;
  title: string;
  targetMinor: number;
  savedMinor: number;
  targetDate: string;
  createdAt: string;
  currencyCode: CurrencyCode;
  /** Account holding actual, journal-backed savings for this goal. */
  accountId?: string;
  /** Historical saved figure carried over from the v1 manual tracker; not an account balance. */
  legacySavedMinor?: number;
};

export type WorkspaceV2 = {
  schemaVersion: 2;
  ledgerCurrencyCode: "BDT";
  displayCurrencyCode: string;
  accounts: LedgerAccount[];
  entries: JournalEntry[];
  budgets: WorkspaceBudgetV2[];
  goals: WorkspaceGoalV2[];
  migration: {
    sourceSchemaVersion: 1;
    migratedAt: string;
    reconciliationRequired: true;
  };
};

function makeCategoryAccountId(direction: "income" | "expense", category: string): string {
  const encoded = Array.from(category)
    .map((character) => character.codePointAt(0)?.toString(16) ?? "0")
    .join("-");
  return "legacy-" + direction + "-" + encoded;
}

export function migrateWorkspaceV1BackupToV2(
  backup: unknown,
  migratedAt = new Date().toISOString(),
): WorkspaceV2 | null {
  const validated = validateWorkspaceBackup(backup);
  if (!validated) return null;

  const workspace: WorkspaceData = validated;
  const legacyAccount: LedgerAccount = {
    id: "legacy-unreconciled-bdt",
    name: "Imported balance (unreconciled)",
    currencyCode: "BDT",
    accountType: "asset",
    active: true,
    reconciliationRequired: true,
  };

  const accounts: LedgerAccount[] = [legacyAccount];
  const categoryAccounts = new Map<string, LedgerAccount>();

  for (const transaction of workspace.transactions) {
    const key = transaction.direction + "::" + transaction.category;
    if (!categoryAccounts.has(key)) {
      const account: LedgerAccount = {
        id: makeCategoryAccountId(transaction.direction, transaction.category),
        name: transaction.category,
        currencyCode: "BDT",
        accountType: transaction.direction === "income" ? "income" : "expense",
        active: true,
        reconciliationRequired: false,
      };
      categoryAccounts.set(key, account);
      accounts.push(account);
    }
  }

  const entries: JournalEntry[] = workspace.transactions.map((transaction) => {
    const categoryAccount = categoryAccounts.get(
      transaction.direction + "::" + transaction.category,
    );
    if (!categoryAccount) throw new Error("Could not map a legacy transaction category.");

    const amount = transaction.amountPoisha;
    const postings = transaction.direction === "income"
      ? [
          { accountId: legacyAccount.id, amountMinor: amount, functionalAmountMinor: amount },
          { accountId: categoryAccount.id, amountMinor: -amount, functionalAmountMinor: -amount },
        ]
      : [
          { accountId: categoryAccount.id, amountMinor: amount, functionalAmountMinor: amount },
          { accountId: legacyAccount.id, amountMinor: -amount, functionalAmountMinor: -amount },
        ];

    return {
      id: "legacy-entry-" + transaction.id,
      date: transaction.date,
      description: transaction.title,
      entryType: "transaction",
      functionalCurrencyCode: "BDT",
      postings,
      status: "posted",
      metadata: {
        legacyTransactionId: transaction.id,
        category: transaction.category,
        direction: transaction.direction,
        paymentMethod: transaction.paymentMethod,
        note: transaction.note,
      },
    };
  });

  return {
    schemaVersion: 2,
    ledgerCurrencyCode: "BDT",
    displayCurrencyCode: "BDT",
    accounts,
    entries,
    budgets: workspace.budgets.map((budget) => ({
      id: budget.id,
      category: budget.category,
      month: budget.month,
      limitMinor: budget.limitPoisha,
      currencyCode: "BDT",
    })),
    goals: workspace.goals.map((goal) => ({
      id: goal.id,
      title: goal.title,
      targetMinor: goal.targetPoisha,
      savedMinor: goal.savedPoisha,
      targetDate: goal.targetDate,
      createdAt: goal.createdAt,
      currencyCode: "BDT",
    })),
    migration: {
      sourceSchemaVersion: 1,
      migratedAt,
      reconciliationRequired: true,
    },
  };
}
