import { createTransferEntry, type ExchangeRateQuote, type LedgerAccount } from "./ledger";
import {
  accountBalance,
  addJournalEntry,
  type LedgerWorkspaceData,
} from "./ledgerWorkspace";
import { getCurrencyMetadata, type CurrencyCode } from "../lib/currency";
import type { WorkspaceBudgetV2, WorkspaceGoalV2 } from "./migrations";

function isMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function saveLedgerBudget(
  workspace: LedgerWorkspaceData,
  input: { id: string; category: string; month: string; limitMinor: number },
): LedgerWorkspaceData {
  if (!input.id.trim() || !input.category.trim() || input.category.length > 80) {
    throw new Error("Choose a valid budget category.");
  }
  if (!isMonth(input.month)) throw new Error("Choose a valid budget month.");
  if (!Number.isSafeInteger(input.limitMinor) || input.limitMinor <= 0) {
    throw new Error("Budget limit must be a positive safe integer.");
  }
  const duplicate = workspace.budgets.find((budget) =>
    budget.category === input.category && budget.month === input.month && budget.id !== input.id,
  );
  if (duplicate) {
    return {
      ...workspace,
      budgets: workspace.budgets.map((budget) => budget.id === duplicate.id
        ? { ...budget, limitMinor: input.limitMinor }
        : budget),
    };
  }
  const budget: WorkspaceBudgetV2 = {
    id: input.id,
    category: input.category,
    month: input.month,
    limitMinor: input.limitMinor,
    currencyCode: workspace.ledgerCurrencyCode,
  };
  const exists = workspace.budgets.some((item) => item.id === input.id);
  return {
    ...workspace,
    budgets: exists
      ? workspace.budgets.map((item) => item.id === input.id ? budget : item)
      : [...workspace.budgets, budget],
  };
}

export function deleteLedgerBudget(
  workspace: LedgerWorkspaceData,
  budgetId: string,
): LedgerWorkspaceData {
  if (!workspace.budgets.some((budget) => budget.id === budgetId)) {
    throw new Error("Budget not found.");
  }
  return { ...workspace, budgets: workspace.budgets.filter((budget) => budget.id !== budgetId) };
}

export function createLedgerGoal(
  workspace: LedgerWorkspaceData,
  input: {
    id: string;
    title: string;
    targetMinor: number;
    currencyCode: CurrencyCode;
    targetDate: string;
    createdAt: string;
  },
): LedgerWorkspaceData {
  if (!input.id.trim() || !input.title.trim() || input.title.length > 120) {
    throw new Error("Give your savings goal a name.");
  }
  if (!Number.isSafeInteger(input.targetMinor) || input.targetMinor <= 0) {
    throw new Error("Goal target must be a positive safe integer.");
  }
  if (input.targetDate !== "" && !isDate(input.targetDate)) {
    throw new Error("Choose a valid target date.");
  }
  if (!isDate(input.createdAt)) throw new Error("Goal creation date must be valid.");
  getCurrencyMetadata(input.currencyCode);
  if (workspace.goals.some((goal) => goal.id === input.id)) throw new Error("A goal with this ID already exists.");
  const accountId = "goal-reserve-" + input.id;
  if (workspace.accounts.some((account) => account.id === accountId)) {
    throw new Error("A savings reserve account with this ID already exists.");
  }

  const account: LedgerAccount = {
    id: accountId,
    name: "Goal reserve · " + input.title.trim(),
    currencyCode: input.currencyCode,
    accountType: "asset",
    active: true,
    reconciliationRequired: false,
  };
  const goal: WorkspaceGoalV2 = {
    id: input.id,
    title: input.title.trim(),
    targetMinor: input.targetMinor,
    savedMinor: 0,
    targetDate: input.targetDate,
    createdAt: input.createdAt,
    currencyCode: input.currencyCode,
    accountId,
  };
  return {
    ...workspace,
    accounts: [...workspace.accounts, account],
    goals: [...workspace.goals, goal],
  };
}

export function updateLedgerGoal(
  workspace: LedgerWorkspaceData,
  goalId: string,
  input: { title: string; targetMinor: number; targetDate: string },
): LedgerWorkspaceData {
  const goal = workspace.goals.find((item) => item.id === goalId);
  if (!goal) throw new Error("Savings goal not found.");
  if (!input.title.trim() || input.title.length > 120) throw new Error("Give your savings goal a valid name.");
  if (!Number.isSafeInteger(input.targetMinor) || input.targetMinor <= 0) throw new Error("Goal target must be a positive safe integer.");
  if (input.targetDate !== "" && !isDate(input.targetDate)) throw new Error("Choose a valid target date.");

  const next = {
    ...workspace,
    accounts: goal.accountId
      ? workspace.accounts.map((account) => account.id === goal.accountId
        ? { ...account, name: "Goal reserve · " + input.title.trim() }
        : account)
      : workspace.accounts,
    goals: workspace.goals.map((item) => item.id === goalId
      ? { ...item, title: input.title.trim(), targetMinor: input.targetMinor, targetDate: input.targetDate }
      : item),
  };
  return next;
}

/**
 * Attaches a previously manual v1 goal to a zero-balance asset account.
 * Its old saved figure is retained as a separate legacy snapshot and is not
 * silently converted into a real ledger balance.
 */
export function linkLegacyGoalToLedger(
  workspace: LedgerWorkspaceData,
  goalId: string,
): LedgerWorkspaceData {
  const goal = workspace.goals.find((item) => item.id === goalId);
  if (!goal) throw new Error("Savings goal not found.");
  if (goal.accountId) return workspace;
  const accountId = "goal-reserve-" + goal.id;
  if (workspace.accounts.some((account) => account.id === accountId)) {
    throw new Error("A reserve account already exists for this goal.");
  }
  const account: LedgerAccount = {
    id: accountId,
    name: "Goal reserve · " + goal.title,
    currencyCode: goal.currencyCode,
    accountType: "asset",
    active: true,
    reconciliationRequired: false,
  };
  return {
    ...workspace,
    accounts: [...workspace.accounts, account],
    goals: workspace.goals.map((item) => item.id === goalId
      ? {
          ...item,
          accountId,
          legacySavedMinor: (item.legacySavedMinor ?? 0) + item.savedMinor,
          savedMinor: 0,
        }
      : item),
  };
}

export function ledgerGoalBalance(
  workspace: LedgerWorkspaceData,
  goal: WorkspaceGoalV2,
): number {
  if (!goal.accountId) return goal.savedMinor;
  return accountBalance(workspace, goal.accountId);
}

export function postGoalMovement(
  workspace: LedgerWorkspaceData,
  input: {
    goalId: string;
    direction: "deposit" | "withdraw";
    otherAccountId: string;
    otherAmountMinor: number;
    goalAmountMinor: number;
    date: string;
    otherRate: ExchangeRateQuote;
    goalRate: ExchangeRateQuote;
    entryId: string;
  },
): LedgerWorkspaceData {
  const goal = workspace.goals.find((item) => item.id === input.goalId);
  if (!goal) throw new Error("Savings goal not found.");
  if (!goal.accountId) throw new Error("Link this legacy goal to the ledger before moving money.");
  const reserve = workspace.accounts.find((account) => account.id === goal.accountId);
  const other = workspace.accounts.find((account) => account.id === input.otherAccountId);
  const fx = workspace.accounts.find((account) => account.id === "system-fx-adjustment");
  if (!reserve || !reserve.active || reserve.accountType !== "asset") {
    throw new Error("The goal reserve account is unavailable.");
  }
  if (!other || !other.active || other.accountType !== "asset" || other.id.startsWith("goal-reserve-") || other.id.startsWith("legacy-")) {
    throw new Error("Choose an active, real asset account.");
  }
  if (!fx) throw new Error("The foreign-exchange adjustment account is missing.");
  if (!Number.isSafeInteger(input.otherAmountMinor) || input.otherAmountMinor <= 0 ||
      !Number.isSafeInteger(input.goalAmountMinor) || input.goalAmountMinor <= 0) {
    throw new Error("Both movement amounts must be positive.");
  }
  if (input.direction === "deposit" && accountBalance(workspace, other.id) < input.otherAmountMinor) {
    throw new Error("The selected account does not have enough available balance for this deposit.");
  }
  if (input.direction === "withdraw" && accountBalance(workspace, reserve.id) < input.goalAmountMinor) {
    throw new Error("The savings reserve does not have enough available balance for this withdrawal.");
  }
  if (!isDate(input.date)) throw new Error("Choose a valid movement date.");

  const source = input.direction === "deposit" ? other : reserve;
  const destination = input.direction === "deposit" ? reserve : other;
  const sourceAmountMinor = input.direction === "deposit" ? input.otherAmountMinor : input.goalAmountMinor;
  const destinationAmountMinor = input.direction === "deposit" ? input.goalAmountMinor : input.otherAmountMinor;
  const sourceRate = input.direction === "deposit" ? input.otherRate : input.goalRate;
  const destinationRate = input.direction === "deposit" ? input.goalRate : input.otherRate;

  if (
    sourceRate.baseCurrencyCode !== source.currencyCode ||
    sourceRate.quoteCurrencyCode !== workspace.ledgerCurrencyCode ||
    destinationRate.baseCurrencyCode !== destination.currencyCode ||
    destinationRate.quoteCurrencyCode !== workspace.ledgerCurrencyCode
  ) {
    throw new Error("The exchange-rate currencies do not match the accounts.");
  }

  const entry = createTransferEntry({
    id: input.entryId,
    date: input.date,
    description: (input.direction === "deposit" ? "Goal deposit · " : "Goal withdrawal · ") + goal.title,
    functionalCurrencyCode: workspace.ledgerCurrencyCode,
    sourceAccount: source,
    destinationAccount: destination,
    sourceAmountMinor,
    destinationAmountMinor,
    sourceRate,
    destinationRate,
    fxAdjustmentAccount: fx,
  });
  entry.metadata = {
    goalId: goal.id,
    goalMovement: input.direction,
    goalTitle: goal.title,
  };
  return addJournalEntry(workspace, entry, [sourceRate, destinationRate]);
}

export function archiveLedgerGoal(
  workspace: LedgerWorkspaceData,
  goalId: string,
): LedgerWorkspaceData {
  const goal = workspace.goals.find((item) => item.id === goalId);
  if (!goal) throw new Error("Savings goal not found.");
  const balance = ledgerGoalBalance(workspace, goal);
  if (balance !== 0) throw new Error("Move all money out of this goal reserve before archiving it.");
  if (goal.accountId) {
    return {
      ...workspace,
      accounts: workspace.accounts.map((account) => account.id === goal.accountId
        ? { ...account, active: false }
        : account),
      goals: workspace.goals.filter((item) => item.id !== goalId),
    };
  }
  return { ...workspace, goals: workspace.goals.filter((item) => item.id !== goalId) };
}
