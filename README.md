# TakaFlow

**A local-first personal finance workspace built around an auditable multi-currency ledger.**

TakaFlow brings accounts, transactions, budgets, savings goals and reporting into one browser-based application. The goal is to make everyday money management clear without pretending to know balances or transactions that the user has not recorded.

## What is implemented

### Financial workspace
- Multi-currency asset and liability accounts.
- Double-entry journal for income, expenses, transfers and opening balances.
- Manual, dated exchange-rate quotes for foreign-currency activity.
- Reconciliation snapshots that compare statements with the ledger without silently changing balances.
- Transaction editing through reversal and replacement, preserving journal history.
- Dashboard and reports based on posted ledger transactions.

### Planning
- Monthly budgets denominated in the ledger's functional currency.
- Budget actuals derived from posted expense transactions and their functional-currency valuations.
- Currency-specific savings goals with dedicated reserve accounts.
- Goal deposits and withdrawals recorded as account-to-account transfers, not income or expenses.
- Historical v1 savings figures retained as historical information during migration, never invented as current account assets.

### Data ownership
- Browser IndexedDB is the system of record.
- One schema-v3 JSON backup contains the legacy compatibility workspace and the complete financial ledger.
- Restore validates both data stores and writes them in one IndexedDB transaction.
- Transaction CSV export supports spreadsheet analysis.
- No cloud sync, bank connection, payment provider, or remote financial-data storage is enabled.

### Phone experience
- Responsive desktop and mobile layouts.
- Installable Progressive Web App foundation with manifest, icons, service worker and offline application-shell caching.
- Android/Chrome installation prompt and iOS Safari Add to Home Screen guidance.
- The PWA is a web application, not a native APK or App Store package.
- App code can be cached for offline use after an initial online visit. Personal data remains local to that browser installation.

## Architecture

- Frontend: React 19, TypeScript, Vite 6.
- Charts: Apache ECharts.
- Browser persistence: IndexedDB.
- Backend foundation: Python 3.12, FastAPI.
- Tests: Vitest and Pytest.

The FastAPI backend currently contains a separate allocation-preview example. It is not used to persist or synchronize personal finance records.

See [architecture notes](docs/architecture.md), [financial model](docs/financial-model-v2.md), and [financial rules](docs/financial-rules.md).

## Run locally

Requirements: Node.js 22.12 or newer and npm.

```bash
cd frontend
npm install
npm run dev
```

Open http://127.0.0.1:5173.

Run frontend tests and production build from the frontend directory:

```bash
npm run test -- --run
npm run build
```

Run backend tests from the repository root:

```bash
python -m pip install -r backend/requirements.txt
python -m pytest backend/tests
```

The API example can be started separately:

```bash
uvicorn app.main:app --app-dir backend --reload
```

## Hosting

The frontend can be deployed as a static site. A GitHub Actions workflow is prepared for GitHub Pages project hosting at:

`https://swagata-10.github.io/takaflow/`

The project-site build uses the `/takaflow/` base path. On GitHub Free, Pages requires a public repository. Publishing the repository also makes its source, branch history, pull requests, Actions logs and code visible to everyone. Review the repository's commit metadata and history before changing visibility.

## Important limitations

- Data stays in the browser profile and origin where it was entered. It does not automatically appear on another device.
- Moving to a new device requires exporting and restoring the full schema-v3 backup.
- Local IndexedDB is not encrypted application storage. Anyone with access to the same unlocked browser profile may be able to access the records.
- Exchange rates are manual; no live FX provider is connected.
- No authentication, cloud synchronization, bank/mobile-wallet integration, or native mobile wrapper is implemented.
- The frontend has not been independently security-audited or penetration-tested.
- This repository is a software project, not a regulated financial service or a source of financial advice.

## Contributing and security

Do not commit personal financial records, backup files, passwords, API keys, database files, or real `.env` files. The repository ignores local environment files and database exports, but contributors should still review changes before pushing.

For a security concern, contact the repository owner privately rather than opening a public issue with exploit details.
