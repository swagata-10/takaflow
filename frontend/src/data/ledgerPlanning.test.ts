import { describe, expect, it } from "vitest";
import { createAccountWithOpeningBalance, createEmptyLedgerWorkspace, accountBalance } from "./ledgerWorkspace";
import type { LedgerAccount, ExchangeRateQuote } from "./ledger";
import {
  archiveLedgerGoal,
  createLedgerGoal,
  ledgerGoalBalance,
  linkLegacyGoalToLedger,
  postGoalMovement,
  saveLedgerBudget,
} from "./ledgerPlanning";
import type { LedgerWorkspaceData } from "./ledgerWorkspace";

function workspaceWithBdtBank(): LedgerWorkspaceData {
  const empty = createEmptyLedgerWorkspace("BDT");
  const account: LedgerAccount = {
    id: "bank-bdt",
    name: "Daily bank",
    currencyCode: "BDT",
    accountType: "asset",
    active: true,
    reconciliationRequired: false,
  };
  return createAccountWithOpeningBalance(empty, {
    account,
    amountMinor: 2000000,
    date: "2026-12-01",
    entryId: "opening-bank",
  });
}

const identityBdt: ExchangeRateQuote = {
  id: "identity-bdt",
  baseCurrencyCode: "BDT",
  quoteCurrencyCode: "BDT",
  rateNumerator: 1,
  rateDenominator: 1,
  effectiveAt: "2026-12-31",
  source: "identity-test",
};

const usdToBdt: ExchangeRateQuote = {
  id: "usd-bdt",
  baseCurrencyCode: "USD",
  quoteCurrencyCode: "BDT",
  rateNumerator: 245,
  rateDenominator: 2,
  effectiveAt: "2026-12-31",
  source: "manual-test",
};

describe("ledger-backed planning", () => {
  it("stores budgets in the functional ledger currency and upserts the same category/month", () => {
    const initial = createEmptyLedgerWorkspace("USD");
    const first = saveLedgerBudget(initial, {
      id: "budget-one", category: "Food & groceries", month: "2026-12", limitMinor: 50000,
    });
    const updated = saveLedgerBudget(first, {
      id: "budget-two", category: "Food & groceries", month: "2026-12", limitMinor: 75000,
    });
    expect(updated.budgets).toHaveLength(1);
    expect(updated.budgets[0]).toMatchObject({
      id: "budget-one",
      limitMinor: 75000,
      currencyCode: "USD",
    });
  });

  it("rejects invalid budget periods and unsafe limits", () => {
    const initial = createEmptyLedgerWorkspace("BDT");
    expect(() => saveLedgerBudget(initial, {
      id: "budget-bad", category: "Food", month: "2026-13", limitMinor: 100,
    })).toThrow(/month/);
    expect(() => saveLedgerBudget(initial, {
      id: "budget-bad", category: "Food", month: "2026-12", limitMinor: Number.MAX_SAFE_INTEGER + 1,
    })).toThrow(/positive safe integer/);
  });

  it("creates a multi-currency goal with a dedicated zero-balance asset reserve", () => {
    const initial = createEmptyLedgerWorkspace("BDT");
    const next = createLedgerGoal(initial, {
      id: "goal-trip",
      title: "Japan trip",
      targetMinor: 250000,
      currencyCode: "JPY",
      targetDate: "2027-12-31",
      createdAt: "2026-12-31",
    });
    const goal = next.goals[0];
    expect(goal.accountId).toBe("goal-reserve-goal-trip");
    expect(next.accounts.find((account) => account.id === goal.accountId)).toMatchObject({
      currencyCode: "JPY",
      accountType: "asset",
      active: true,
    });
    expect(ledgerGoalBalance(next, goal)).toBe(0);
  });

  it("records a goal deposit as a transfer, not income or expense", () => {
    const initial = workspaceWithBdtBank();
    const withGoal = createLedgerGoal(initial, {
      id: "goal-usd",
      title: "Travel fund",
      targetMinor: 100000,
      currencyCode: "USD",
      targetDate: "",
      createdAt: "2026-12-31",
    });
    const next = postGoalMovement(withGoal, {
      goalId: "goal-usd",
      direction: "deposit",
      otherAccountId: "bank-bdt",
      otherAmountMinor: 1225000,
      goalAmountMinor: 10000,
      date: "2026-12-31",
      otherRate: identityBdt,
      goalRate: usdToBdt,
      entryId: "goal-deposit",
    });
    const goal = next.goals[0];
    expect(ledgerGoalBalance(next, goal)).toBe(10000);
    expect(accountBalance(next, "bank-bdt")).toBe(775000);
    expect(next.entries.at(-1)?.entryType).toBe("transfer");
    expect(next.entries.at(-1)?.metadata?.goalMovement).toBe("deposit");
    expect(next.entries.at(-1)?.postings.reduce((sum, posting) => sum + posting.functionalAmountMinor, 0)).toBe(0);
  });

  it("withdraws from a goal reserve without recording spending", () => {
    const initial = workspaceWithBdtBank();
    const withGoal = createLedgerGoal(initial, {
      id: "goal-bdt",
      title: "Rainy day",
      targetMinor: 100000,
      currencyCode: "BDT",
      targetDate: "",
      createdAt: "2026-12-31",
    });
    const funded = postGoalMovement(withGoal, {
      goalId: "goal-bdt",
      direction: "deposit",
      otherAccountId: "bank-bdt",
      otherAmountMinor: 50000,
      goalAmountMinor: 50000,
      date: "2026-12-31",
      otherRate: identityBdt,
      goalRate: { ...identityBdt, id: "identity-goal-bdt" },
      entryId: "goal-deposit-bdt",
    });
    const withdrawn = postGoalMovement(funded, {
      goalId: "goal-bdt",
      direction: "withdraw",
      otherAccountId: "bank-bdt",
      otherAmountMinor: 20000,
      goalAmountMinor: 20000,
      date: "2026-12-31",
      otherRate: { ...identityBdt, id: "identity-destination-bdt" },
      goalRate: { ...identityBdt, id: "identity-source-bdt" },
      entryId: "goal-withdraw-bdt",
    });
    expect(ledgerGoalBalance(withdrawn, withdrawn.goals[0])).toBe(30000);
    expect(accountBalance(withdrawn, "bank-bdt")).toBe(1970000);
    expect(withdrawn.entries.at(-1)?.entryType).toBe("transfer");
  });

  it("keeps old manual goal savings separate when linking the goal to an account", () => {
    const initial = {
      ...createEmptyLedgerWorkspace("BDT"),
      goals: [{
        id: "old-goal",
        title: "Old goal",
        targetMinor: 50000,
        savedMinor: 12000,
        targetDate: "",
        createdAt: "2026-12-01",
        currencyCode: "BDT" as const,
      }],
    };
    const next = linkLegacyGoalToLedger(initial, "old-goal");
    expect(next.goals[0].savedMinor).toBe(0);
    expect(next.goals[0].legacySavedMinor).toBe(12000);
    expect(ledgerGoalBalance(next, next.goals[0])).toBe(0);
  });

  it("does not archive a goal while money remains in its reserve", () => {
    const initial = workspaceWithBdtBank();
    const withGoal = createLedgerGoal(initial, {
      id: "goal-live",
      title: "Live goal",
      targetMinor: 50000,
      currencyCode: "BDT",
      targetDate: "",
      createdAt: "2026-12-31",
    });
    const funded = postGoalMovement(withGoal, {
      goalId: "goal-live",
      direction: "deposit",
      otherAccountId: "bank-bdt",
      otherAmountMinor: 10000,
      goalAmountMinor: 10000,
      date: "2026-12-31",
      otherRate: identityBdt,
      goalRate: { ...identityBdt, id: "identity-goal-live" },
      entryId: "goal-deposit-live",
    });
    expect(() => archiveLedgerGoal(funded, "goal-live")).toThrow(/Move all money out/);
  });
});
