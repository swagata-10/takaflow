# Architecture notes

## Product shape

TakaFlow is currently a single-user, local-first personal finance application. The browser is the system of record for the active workspace. Desktop and mobile layouts share the same financial domain and storage adapter while using responsive navigation and information hierarchy.

## Current components

- React + TypeScript + Vite client.
- IndexedDB persistence through a small adapter in frontend/src/lib/storage.ts.
- Pure data types and backup validation in frontend/src/data/model.ts.
- Integer-poisha parsing and formatting in the money utility.
- Apache ECharts for transaction-derived cash-flow visualization.
- FastAPI remains a separate API foundation for the experimental allocation-preview calculation.
- Vitest and Pytest cover frontend utility/data validation and backend domain/API behavior.

## Data flow

UI events produce validated domain records. The workspace model is persisted as one versioned IndexedDB value. Derived dashboard metrics, budget usage, goal progress, and reports are calculated from the same stored transactions and plan records. They are not separate copies of transaction data.

Money input is parsed to integer poisha before a record can be saved. UI aggregates are derived from these integer records. Forecasts and sample numbers are not silently added to actuals.

## Local persistence and backup

- Database: takaflow-local.
- Object store: workspace.
- Current workspace key: current.
- Data schema version: 1.
- JSON backups include the application name, schema version, export timestamp, and complete workspace data.
- Restore validates the backup format and each record before replacing the current workspace.
- CSV export is intended for transaction analysis and is not a full-restoration format.

IndexedDB data is scoped to the browser origin and browser profile. Clearing site data, using another browser profile, or moving to another device can make it unavailable. A backup stored separately is the recovery path.

## Not yet implemented

- Authentication, user ownership, and remote database persistence.
- PostgreSQL migrations and API CRUD endpoints for user records.
- Multi-device synchronization, mutation outbox, idempotency, retries, conflict resolution, and recovery.
- Bank or mobile-wallet integrations.
- Account balances, opening balances, transfers, pending transactions, and reconciliation.
- Safe-to-spend policy and cash-flow forecasts.

These are separate security and product milestones, not switches that can safely be enabled by changing a configuration value.

## Security boundaries

- No bank passwords, payment credentials, or provider tokens are requested or stored.
- Local browser persistence is not encrypted application storage. A person with access to the same unlocked browser profile may be able to access its records.
- Never commit real financial data, backups, tokens, environment files, or credentials.
- A future remote API must validate identity, authorization, ownership, rate limits, and audit requirements before exposing any personal records.
- Schema migrations must be additive and tested before destructive changes.
