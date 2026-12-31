import { describe, expect, it } from "vitest";
import { makeBackup, type WorkspaceData } from "./model";
import { migrateWorkspaceV1BackupToV2 } from "./migrations";
import { calculateAccountBalanceMinor } from "./ledger";

const legacyWorkspace: WorkspaceData = {
  schemaVersion: 1,
  transactions: [
    {
      id: "tx-income", title: "Allowance", category: "Other income",
      date: "2026-12-01", direction: "income", amountPoisha: 300000,
      paymentMethod: "Bank", note: "Monthly allowance",
    },
    {
      id: "tx-food", title: "Lunch", category: "Food & groceries",
      date: "2026-12-02", direction: "expense", amountPoisha: 12500,
      paymentMethod: "Cash", note: "",
    },
  ],
  budgets: [{ id: "budget-food", category: "Food & groceries", month: "2026-12", limitPoisha: 50000 }],
  goals: [{ id: "goal-emergency", title: "Emergency fund", targetPoisha: 1000000, savedPoisha: 200000, targetDate: "", createdAt: "2026-12-01" }],
};

describe("workspace v1 to v2 migration", () => {
  it("preserves transactions as balanced ledger entries and retains legacy metadata", () => {
    const migrated = migrateWorkspaceV1BackupToV2(
      makeBackup(legacyWorkspace),
      "2026-12-31T12:00:00.000Z",
    );

    expect(migrated).not.toBeNull();
    expect(migrated?.schemaVersion).toBe(2);
    expect(migrated?.entries).toHaveLength(2);
    expect(migrated?.entries[0].metadata).toMatchObject({
      legacyTransactionId: "tx-income",
      paymentMethod: "Bank",
      direction: "income",
    });
    for (const entry of migrated?.entries ?? []) {
      expect(entry.postings.reduce((sum, posting) => sum + posting.functionalAmountMinor, 0)).toBe(0);
    }
  });

  it("marks imported balances as unreconciled instead of inventing an opening balance", () => {
    const migrated = migrateWorkspaceV1BackupToV2(makeBackup(legacyWorkspace));
    const legacyAccount = migrated?.accounts.find((account) => account.id === "legacy-unreconciled-bdt");

    expect(legacyAccount?.reconciliationRequired).toBe(true);
    expect(migrated?.migration.reconciliationRequired).toBe(true);
    expect(calculateAccountBalanceMinor(legacyAccount!, migrated!.entries)).toBe(287500);
  });

  it("preserves budgets and goals in BDT", () => {
    const migrated = migrateWorkspaceV1BackupToV2(makeBackup(legacyWorkspace));

    expect(migrated?.budgets[0]).toMatchObject({ limitMinor: 50000, currencyCode: "BDT" });
    expect(migrated?.goals[0]).toMatchObject({ targetMinor: 1000000, savedMinor: 200000, currencyCode: "BDT" });
  });

  it("rejects malformed backups without returning a partial migration", () => {
    expect(migrateWorkspaceV1BackupToV2({ app: "TakaFlow", schemaVersion: 99 })).toBeNull();
  });
});
