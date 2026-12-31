import { describe, expect, it } from "vitest";
import { makeBackup, validateWorkspaceBackup, type WorkspaceData } from "../data/model";

const sample: WorkspaceData = {
  schemaVersion: 1,
  transactions: [{
    id: "tx-1",
    title: "Lunch",
    category: "Food & groceries",
    date: "2026-12-31",
    direction: "expense",
    amountPoisha: 12500,
    paymentMethod: "Cash",
    note: "",
  }],
  budgets: [{ id: "budget-1", category: "Food & groceries", month: "2026-12", limitPoisha: 500000 }],
  goals: [{ id: "goal-1", title: "Emergency fund", targetPoisha: 1000000, savedPoisha: 250000, targetDate: "", createdAt: "2026-12-01" }],
};

describe("workspace backups", () => {
  it("accepts and preserves a valid backup", () => {
    expect(validateWorkspaceBackup(makeBackup(sample))).toEqual(sample);
  });

  it("rejects unknown formats and malformed transactions", () => {
    expect(validateWorkspaceBackup({ app: "Other", schemaVersion: 1, data: sample })).toBeNull();
    const malformed = makeBackup(sample);
    malformed.data.transactions[0].amountPoisha = -1;
    expect(validateWorkspaceBackup(malformed)).toBeNull();
  });

  it("rejects unsafe money values and invalid budget months", () => {
    const malformedMoney = makeBackup(sample);
    malformedMoney.data.goals[0].targetPoisha = Number.MAX_SAFE_INTEGER + 1;
    expect(validateWorkspaceBackup(malformedMoney)).toBeNull();

    const malformedMonth = makeBackup(sample);
    malformedMonth.data.budgets[0].month = "2026-13";
    expect(validateWorkspaceBackup(malformedMonth)).toBeNull();
  });

  it("allows a goal to be partially saved without a target date", () => {
    expect(validateWorkspaceBackup(makeBackup(sample))?.goals[0].savedPoisha).toBe(250000);
  });
});
