import type { CurrencyCode } from "../lib/currency";

export const EXPENSE_CATEGORIES = [
  "Food & groceries",
  "Transport",
  "Housing",
  "Bills & utilities",
  "Shopping",
  "Health",
  "Education",
  "Entertainment",
  "Personal",
  "Other",
] as const;

export const INCOME_CATEGORIES = [
  "Salary",
  "Freelance",
  "Business",
  "Gift",
  "Other income",
] as const;

export type Direction = "income" | "expense";

export type Transaction = {
  id: string;
  title: string;
  category: string;
  date: string;
  direction: Direction;
  /** Legacy BDT minor units; v2 ledger projections mirror the functional amount here for existing analytics. */
  amountPoisha: number;
  paymentMethod: string;
  note: string;
  /** Original account-currency amount when projected from the v2 ledger. */
  amountMinor?: number;
  currencyCode?: CurrencyCode;
  functionalAmountMinor?: number;
  functionalCurrencyCode?: CurrencyCode;
  accountId?: string;
  accountName?: string;
  ledgerEntryId?: string;
};

export type Budget = {
  id: string;
  category: string;
  month: string;
  limitPoisha: number;
};

export type Goal = {
  id: string;
  title: string;
  targetPoisha: number;
  savedPoisha: number;
  targetDate: string;
  createdAt: string;
};

export type WorkspaceData = {
  schemaVersion: 1;
  transactions: Transaction[];
  budgets: Budget[];
  goals: Goal[];
};

export const EMPTY_WORKSPACE: WorkspaceData = {
  schemaVersion: 1,
  transactions: [],
  budgets: [],
  goals: [],
};

export function isSafePositiveMoney(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown, max = 160): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  return parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day;
}

function isMonth(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function validateWorkspaceBackup(value: unknown): WorkspaceData | null {
  if (!isRecord(value) || value.app !== "TakaFlow" || value.schemaVersion !== 1 || !isRecord(value.data)) {
    return null;
  }

  const data = value.data;
  if (!Array.isArray(data.transactions) || !Array.isArray(data.budgets) || !Array.isArray(data.goals)) {
    return null;
  }

  if (data.transactions.length > 100000 || data.budgets.length > 10000 || data.goals.length > 10000) {
    return null;
  }

  const transactions: Transaction[] = [];
  for (const item of data.transactions) {
    if (
      !isRecord(item) ||
      !isText(item.id, 100) ||
      !isText(item.title, 120) ||
      !isText(item.category, 80) ||
      !isDate(item.date) ||
      (item.direction !== "income" && item.direction !== "expense") ||
      !isSafePositiveMoney(item.amountPoisha) ||
      !isText(item.paymentMethod, 60) ||
      typeof item.note !== "string" ||
      item.note.length > 500
    ) {
      return null;
    }
    transactions.push({
      id: item.id,
      title: item.title,
      category: item.category,
      date: item.date,
      direction: item.direction,
      amountPoisha: item.amountPoisha,
      paymentMethod: item.paymentMethod,
      note: item.note,
    });
  }

  const budgets: Budget[] = [];
  for (const item of data.budgets) {
    if (
      !isRecord(item) ||
      !isText(item.id, 100) ||
      !isText(item.category, 80) ||
      !isMonth(item.month) ||
      !isSafePositiveMoney(item.limitPoisha)
    ) {
      return null;
    }
    budgets.push({
      id: item.id,
      category: item.category,
      month: item.month,
      limitPoisha: item.limitPoisha,
    });
  }

  const goals: Goal[] = [];
  for (const item of data.goals) {
    if (
      !isRecord(item) ||
      !isText(item.id, 100) ||
      !isText(item.title, 120) ||
      !isSafePositiveMoney(item.targetPoisha) ||
      typeof item.savedPoisha !== "number" ||
      !Number.isSafeInteger(item.savedPoisha) ||
      item.savedPoisha < 0 ||
      !isDate(item.createdAt) ||
      (item.targetDate !== "" && !isDate(item.targetDate))
    ) {
      return null;
    }
    goals.push({
      id: item.id,
      title: item.title,
      targetPoisha: item.targetPoisha,
      savedPoisha: item.savedPoisha,
      targetDate: item.targetDate,
      createdAt: item.createdAt,
    });
  }

  const ids = [
    ...transactions.map((item) => item.id),
    ...budgets.map((item) => item.id),
    ...goals.map((item) => item.id),
  ];
  if (new Set(ids).size !== ids.length) return null;

  return { schemaVersion: 1, transactions, budgets, goals };
}

export function makeBackup(data: WorkspaceData, exportedAt = new Date().toISOString()) {
  return {
    app: "TakaFlow" as const,
    schemaVersion: 1 as const,
    exportedAt,
    data: {
      schemaVersion: 1 as const,
      transactions: data.transactions.map((item) => ({ ...item })),
      budgets: data.budgets.map((item) => ({ ...item })),
      goals: data.goals.map((item) => ({ ...item })),
    },
  };
}
