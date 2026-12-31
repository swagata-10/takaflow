# TakaFlow frontend

The React + TypeScript client for TakaFlow, a local-first personal finance workspace.

## Local development

Requirements: Node.js 22.12 or newer.

```bash
npm install
npm run dev
```

Open http://127.0.0.1:5173.

## Checks

```bash
npm run test -- --run
npm run build
```

For the GitHub Pages project-site build, set `VITE_BASE_PATH=/takaflow/` before running the production build.

## Data and backups

- The original v1 compatibility workspace and the schema-v2 ledger are stored in separate IndexedDB object stores until migration retirement is complete.
- Accounts, transactions, budgets and savings goals use the schema-v2 ledger.
- Settings exports a full schema-v3 JSON backup containing both stores.
- Full restore validates the backup and updates both IndexedDB stores in one read/write transaction.
- CSV export is for transaction analysis and is not a restore format.

## Progressive Web App

The production build includes the web manifest, icons and service worker. The service worker caches the application shell and static app assets; personal finance records remain in local IndexedDB.

The first successful online installation precaches the app shell and Vite's complete built asset graph, including hashed scripts and styles. Wait for service-worker installation to finish before testing offline launch. Android/Chrome can offer installation; on iOS Safari use Share → Add to Home Screen. This is an installable web app, not a native APK or App Store binary.

## Privacy

The application does not send personal finance records to the FastAPI example backend or to GitHub Pages. Browser IndexedDB is not encrypted storage; protect access to the device and browser profile, and keep a full backup somewhere separate.
