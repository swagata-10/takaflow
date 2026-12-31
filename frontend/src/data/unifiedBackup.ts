import { makeBackup, validateWorkspaceBackup, type WorkspaceData } from "./model";
import {
  makeLedgerBackup,
  validateLedgerBackup,
  type LedgerWorkspaceData,
} from "./ledgerWorkspace";

export type UnifiedWorkspaceBackupData = {
  legacyWorkspace: WorkspaceData;
  ledgerWorkspace: LedgerWorkspaceData | null;
};

export function makeUnifiedBackup(
  legacyWorkspace: WorkspaceData,
  ledgerWorkspace: LedgerWorkspaceData | null,
  exportedAt = new Date().toISOString(),
) {
  const legacyBackup = makeBackup(legacyWorkspace, exportedAt);
  if (!validateWorkspaceBackup(legacyBackup)) {
    throw new Error("The legacy workspace is invalid and cannot be included in a unified backup.");
  }
  const ledgerBackup = ledgerWorkspace ? makeLedgerBackup(ledgerWorkspace, exportedAt) : null;
  if (ledgerBackup && !validateLedgerBackup(ledgerBackup)) {
    throw new Error("The financial ledger is invalid and cannot be included in a unified backup.");
  }

  return {
    app: "TakaFlow" as const,
    schemaVersion: 3 as const,
    exportedAt,
    stores: {
      legacyWorkspace: legacyBackup,
      ledgerWorkspace: ledgerBackup,
    },
  };
}

export function validateUnifiedBackup(value: unknown): UnifiedWorkspaceBackupData | null {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) return null;
  const record = value as Record<string, unknown>;
  if (
    record.app !== "TakaFlow" ||
    record.schemaVersion !== 3 ||
    typeof record.exportedAt !== "string" ||
    !Number.isFinite(Date.parse(record.exportedAt)) ||
    typeof record.stores !== "object" ||
    record.stores === null ||
    Array.isArray(record.stores)
  ) return null;

  const stores = record.stores as Record<string, unknown>;
  const legacyWorkspace = validateWorkspaceBackup(stores.legacyWorkspace);
  if (!legacyWorkspace) return null;

  const ledgerWorkspace = stores.ledgerWorkspace === null
    ? null
    : validateLedgerBackup(stores.ledgerWorkspace);
  if (stores.ledgerWorkspace !== null && !ledgerWorkspace) return null;

  return { legacyWorkspace, ledgerWorkspace };
}
