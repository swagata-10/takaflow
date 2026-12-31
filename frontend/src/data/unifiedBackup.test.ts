import { describe, expect, it } from "vitest";
import { EMPTY_WORKSPACE, type WorkspaceData } from "./model";
import { createEmptyLedgerWorkspace } from "./ledgerWorkspace";
import { makeUnifiedBackup, validateUnifiedBackup } from "./unifiedBackup";

const legacy: WorkspaceData = {
  schemaVersion: 1,
  transactions: [{
    id: "legacy-tx",
    title: "Lunch",
    category: "Food & groceries",
    date: "2026-12-31",
    direction: "expense",
    amountPoisha: 2500,
    paymentMethod: "Cash",
    note: "",
  }],
  budgets: [{
    id: "legacy-budget",
    category: "Food & groceries",
    month: "2026-12",
    limitPoisha: 100000,
  }],
  goals: [{
    id: "legacy-goal",
    title: "Emergency reserve",
    targetPoisha: 500000,
    savedPoisha: 100000,
    targetDate: "",
    createdAt: "2026-12-01",
  }],
};

describe("unified schema-v3 backups", () => {
  it("round-trips both legacy and ledger stores in one backup", () => {
    const ledger = createEmptyLedgerWorkspace("BDT");
    const backup = makeUnifiedBackup(legacy, ledger, "2026-12-31T12:00:00.000Z");
    const restored = validateUnifiedBackup(backup);

    expect(restored).toEqual({ legacyWorkspace: legacy, ledgerWorkspace: ledger });
  });

  it("round-trips a legacy-only workspace before a ledger has been created", () => {
    const backup = makeUnifiedBackup(legacy, null, "2026-12-31T12:00:00.000Z");
    const restored = validateUnifiedBackup(backup);

    expect(restored?.legacyWorkspace).toEqual(legacy);
    expect(restored?.ledgerWorkspace).toBeNull();
  });

  it("rejects a backup if either store has been corrupted", () => {
    const backup = makeUnifiedBackup(legacy, createEmptyLedgerWorkspace("BDT"));
    const malformed = structuredClone(backup);
    malformed.stores.legacyWorkspace.data.transactions[0].amountPoisha = -1;
    expect(validateUnifiedBackup(malformed)).toBeNull();
  });

  it("rejects unknown schema versions and missing stores", () => {
    expect(validateUnifiedBackup({
      app: "TakaFlow",
      schemaVersion: 2,
      exportedAt: "2026-12-31T12:00:00.000Z",
      stores: { legacyWorkspace: EMPTY_WORKSPACE, ledgerWorkspace: null },
    })).toBeNull();
  });
});
