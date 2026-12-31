import { EMPTY_WORKSPACE, makeBackup, validateWorkspaceBackup, type WorkspaceData } from "../data/model";
import { validateLedgerWorkspace, type LedgerWorkspaceData } from "../data/ledgerWorkspace";

const DATABASE_NAME = "takaflow-local";
const DATABASE_VERSION = 2;
const STORE_NAME = "workspace";
const WORKSPACE_KEY = "current";
const LEDGER_STORE_NAME = "ledger";
const LEDGER_WORKSPACE_KEY = "current";

let databasePromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("This browser does not provide IndexedDB storage."));
  }

  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);

      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          database.createObjectStore(STORE_NAME);
        }
        if (!database.objectStoreNames.contains(LEDGER_STORE_NAME)) {
          database.createObjectStore(LEDGER_STORE_NAME);
        }
      };

      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          databasePromise = null;
        };
        resolve(database);
      };

      request.onerror = () => {
        databasePromise = null;
        reject(request.error ?? new Error("Could not open local finance storage."));
      };

      request.onblocked = () => {
        databasePromise = null;
        reject(new Error("Local storage is busy in another tab. Close other TakaFlow tabs and retry."));
      };
    });
  }

  return databasePromise;
}

export async function loadWorkspace(): Promise<WorkspaceData> {
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(WORKSPACE_KEY);

    request.onsuccess = () => {
      const value = request.result as WorkspaceData | undefined;
      if (!value) {
        resolve({
          schemaVersion: 1,
          transactions: [...EMPTY_WORKSPACE.transactions],
          budgets: [...EMPTY_WORKSPACE.budgets],
          goals: [...EMPTY_WORKSPACE.goals],
        });
        return;
      }

      if (
        value.schemaVersion !== 1 ||
        !Array.isArray(value.transactions) ||
        !Array.isArray(value.budgets) ||
        !Array.isArray(value.goals)
      ) {
        reject(new Error("The saved workspace could not be read safely. Export or recover a valid backup before continuing."));
        return;
      }

      resolve(value);
    };

    request.onerror = () => reject(request.error ?? new Error("Could not read local finance data."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Reading local finance data was interrupted."));
  });
}

export async function saveWorkspace(workspace: WorkspaceData): Promise<void> {
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(workspace, WORKSPACE_KEY);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not save local finance data."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Saving local finance data was interrupted."));
  });
}


/**
 * The v2 ledger is stored separately from the v1 workspace. This keeps the
 * existing transaction screens and backups intact until a fully tested cutover.
 */
export async function loadLedgerWorkspace(): Promise<unknown | null> {
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(LEDGER_STORE_NAME, "readonly");
    const request = transaction.objectStore(LEDGER_STORE_NAME).get(LEDGER_WORKSPACE_KEY);

    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error ?? new Error("Could not read the account ledger."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Reading the account ledger was interrupted."));
  });
}

export async function saveLedgerWorkspace(workspace: LedgerWorkspaceData): Promise<void> {
  const validated = validateLedgerWorkspace(workspace);
  if (!validated) {
    throw new Error("The account ledger failed validation and was not written to local storage.");
  }

  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(LEDGER_STORE_NAME, "readwrite");
    transaction.objectStore(LEDGER_STORE_NAME).put(validated, LEDGER_WORKSPACE_KEY);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not save the account ledger."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Saving the account ledger was interrupted."));
  });
}


/**
 * Atomically restores both local workspaces. IndexedDB commits both stores or
 * neither, so a failed import cannot leave the legacy and ledger data split.
 */
export async function saveUnifiedWorkspaces(
  legacyWorkspace: WorkspaceData,
  ledgerWorkspace: LedgerWorkspaceData | null,
): Promise<void> {
  if (!validateWorkspaceBackup(makeBackup(legacyWorkspace))) {
    throw new Error("The legacy workspace failed validation and was not restored.");
  }
  if (ledgerWorkspace !== null && !validateLedgerWorkspace(ledgerWorkspace)) {
    throw new Error("The financial ledger failed validation and was not restored.");
  }

  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction([STORE_NAME, LEDGER_STORE_NAME], "readwrite");
    transaction.objectStore(STORE_NAME).put(legacyWorkspace, WORKSPACE_KEY);
    const ledgerStore = transaction.objectStore(LEDGER_STORE_NAME);
    if (ledgerWorkspace === null) ledgerStore.delete(LEDGER_WORKSPACE_KEY);
    else ledgerStore.put(ledgerWorkspace, LEDGER_WORKSPACE_KEY);

    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not restore the unified TakaFlow workspace."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Unified restore was interrupted. No partial restore was committed."));
  });
}
