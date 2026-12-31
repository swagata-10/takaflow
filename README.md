# TakaFlow

TakaFlow is a private, local-first personal finance workspace focused on clear transaction records, practical monthly budgets, savings goals, and honest reporting.

## Current delivery

The current milestone is a usable single-device finance app. It is not a hosted multi-user product.

### Working features

- Responsive desktop and mobile layouts.
- Transaction creation, editing, deletion, search, and income/expense filtering.
- Transaction dates, categories, notes, and payment-method labels.
- BDT amounts parsed into integer poisha before storage.
- IndexedDB persistence in the current browser profile.
- Monthly category budgets compared with recorded expenses.
- Savings goals with editable targets and contribution tracking.
- Reports for a selected month, including category totals and transaction statistics.
- Full-workspace JSON backup and validated restore.
- Transaction CSV export.
- A data/settings screen explaining local storage and destructive actions.
- Automated frontend and backend checks in GitHub Actions.

### Deliberate boundaries

- Records are stored in the browser that is currently being used. They do not automatically travel to another browser, profile, or device.
- No user accounts, remote API persistence, cloud synchronization, bank connections, or mobile-wallet integrations are implemented.
- Payment method labels are user-entered classifications, not live account balances.
- Safe-to-spend is not shown. It needs a reliable account model, pending commitments, and timing rules before it can be calculated honestly.
- Forecasts are not mixed into actual transaction history.
- The backend allocation-preview endpoint remains an isolated calculation example. Its fixed-first allocation policy is provisional and is not used to move or reserve real money in the frontend.

## Technology

- Frontend: React, TypeScript, Vite, Tailwind CSS
- Charts: Apache ECharts
- Local persistence: browser IndexedDB
- Backend foundation: Python, FastAPI
- Tests: Vitest, Pytest

## Run locally

Requirements: Node.js 22.12 or newer and npm.

From the repository root:

    cd frontend
    npm install
    npm run dev

Open http://127.0.0.1:5173.

The API calculation example can be run separately. Use Python 3.12, create and activate a virtual environment, then run:

    python -m pip install -r backend/requirements.txt
    uvicorn app.main:app --app-dir backend --reload

The API is available at http://127.0.0.1:8000 and its documentation at http://127.0.0.1:8000/docs.

## Tests and production build

From the frontend directory:

    npm run test -- --run
    npm run build

From the repository root:

    python -m pytest backend/tests

## Data and backup guidance

The app stores its workspace in IndexedDB for the current browser origin and profile. Export a JSON backup regularly and keep it somewhere separate from the device. Restoring a backup replaces the current workspace after confirmation. CSV export is available for spreadsheet analysis, but CSV files cannot restore budgets and savings goals.

Private repository visibility is not a substitute for application security. Do not commit personal financial records, credentials, API keys, or backups.
