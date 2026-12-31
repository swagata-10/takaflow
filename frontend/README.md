# TakaFlow frontend

The frontend is a local-first personal finance workspace.

## Local development

Requirements: Node.js 22.12 or newer.

    npm install
    npm run dev

Open http://127.0.0.1:5173.

## Checks

    npm run test -- --run
    npm run build

## Local data

Transactions, budgets, and savings goals are saved in IndexedDB for the current browser profile and origin. Use Settings to export a complete JSON backup, restore a validated backup, or export transactions as CSV.

The app does not connect to the backend for transaction persistence. No cloud sync, bank integration, or wallet integration is enabled.
