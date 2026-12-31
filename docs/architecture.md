# TakaFlow architecture

## Product boundary

TakaFlow is a single-user, local-first personal finance application. The browser is the system of record for user-entered data. Desktop and phone use the same application code with responsive navigation. The installable PWA adds an app-like window and offline caching for application code; it does not provide remote synchronization.

## Frontend

- React 19 + TypeScript + Vite 6.
- Apache ECharts for transaction-derived visualizations.
- IndexedDB adapter in `frontend/src/lib/storage.ts`.
- Currency and minor-unit utilities in `frontend/src/lib/currency.ts`.
- Ledger and journal rules in `frontend/src/data/ledger.ts` and `ledgerWorkspace.ts`.
- Ledger transaction projection in `frontend/src/data/ledgerTransactions.ts`.
- Budget and savings-goal rules in `frontend/src/data/ledgerPlanning.ts`.
- Unified schema-v3 export/restore in `frontend/src/data/unifiedBackup.ts`.

## Persistence

Database: `takaflow-local`, IndexedDB version 2.

Object stores:
- `workspace`: original schema-v1 compatibility workspace, including the legacy transactions/budgets/goals shape.
- `ledger`: schema-v2 ledger workspace containing functional currency, display currency, accounts, journal entries, dated exchange-rate quotes, reconciliation snapshots, budgets, goals and migration metadata.

The compatibility workspace is intentionally retained during the cutover. It is not an additional source of truth for the new account, transaction, budget or goal features.

A schema-v3 backup packages the compatibility backup and complete ledger backup together. Restore validates both payloads before opening one IndexedDB read/write transaction over both object stores. The two stores are replaced together or the transaction aborts; a backup without a ledger removes the ledger key.

## Financial model

- Monetary values are stored as safe integer minor units.
- Each journal entry has postings that balance in the ledger's functional currency.
- Accounts retain their own currency; foreign-currency activity uses dated manual quotes.
- Dashboard and report totals use functional-currency valuation.
- A budget is denominated in the workspace functional currency and aggregates posted expenses for the category/month.
- A savings goal owns a separate asset reserve account in its own currency.
- Goal deposits and withdrawals are transfers between a real asset account and the reserve account. They do not count as income or expenses.
- Historical v1 goal savings figures are kept as legacy historical figures when linking a goal; they are not fabricated into an opening balance.

## PWA

The manifest defines standalone display and app icons. The service worker is registered only in production, precaches the application shell and the full Vite build-manifest asset graph during installation, and uses the cached shell as an offline navigation fallback. The app remains usable as a normal website if installation or service workers are unavailable.

The Vite base path is configurable so both root hosting and a GitHub Pages project path are supported. Static hosting serves only application files; personal financial records remain in local IndexedDB.

## Backend

The Python 3.12 FastAPI backend is a separate foundation for deterministic allocation preview calculations. It does not currently own a database, authenticate users, store personal financial records, or synchronize browser data.

## Not implemented

- Authentication, account ownership and API authorization.
- PostgreSQL persistence and migrations for user data.
- Multi-device sync, mutation outbox, idempotency, retry logic, conflict resolution and recovery.
- Bank and mobile-wallet integration.
- Automated exchange-rate provider.
- Native Android/iOS packaging.
- Application-level encryption of local records.
- Formal accounting review, independent security audit or penetration testing.

These require separate design and validation; they cannot be safely enabled by flipping a deployment setting.
