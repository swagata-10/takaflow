import { EMPTY_WORKSPACE, type WorkspaceData } from "../data/model";

const DATABASE_NAME = "takaflow-local";
const DATABASE_VERSION = 1;
const STORE_NAME = "workspace";
const WORKSPACE_KEY = "current";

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
