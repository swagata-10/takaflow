# TakaFlow

A privacy-minded personal finance workspace for tracking money, planning allocations, managing commitments, and understanding what is safe to spend.

## Project status

**Milestone:** Foundation preview

The first working shell is in place. It includes a responsive dashboard, illustrative cash-flow and allocation charts, a transaction-entry preview, a FastAPI API base, integer-poisha domain calculations, automated tests, and CI.

The dashboard currently uses synthetic sample data. Adding a transaction updates only the in-memory preview and does not persist it. No actual account balances, bank/payment connections, user authentication, offline database, or cross-device synchronization are connected yet.

## Foundation preview

- Desktop sidebar and mobile navigation patterns.
- Dashboard metrics and interactive sample cash-flow chart.
- Illustrative income allocation view.
- Searchable transaction list and temporary add-transaction interaction.
- FastAPI health endpoint.
- Allocation preview service using integer poisha and basis points.
- Frontend unit tests and backend domain/API tests.
- GitHub Actions checks and dependency auditing.

## Technology

- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Backend:** Python, FastAPI
- **Charts:** Apache ECharts
- **Testing:** Vitest, Pytest
- **Planned persistence:** IndexedDB locally and PostgreSQL for synchronization

## Repository layout

```text
frontend/   Web application
backend/    API and financial domain services
docs/       Architecture and financial-rule decisions
scripts/    Development helpers
```

## Run locally

### Frontend

Requirements: Node.js 22.12 or newer, and npm.

```bash
cd frontend
npm install
npm run dev
```

The dev server is available at http://127.0.0.1:5173.

### Backend

Requirements: Python 3.12 recommended.

```bash
python -m venv .venv
# Activate the environment, then:
python -m pip install -r backend/requirements.txt
uvicorn app.main:app --app-dir backend --reload
```

The API is available at http://127.0.0.1:8000 and its interactive docs at http://127.0.0.1:8000/docs.

### Tests and production build

```bash
cd frontend
npm run test -- --run
npm run build
```

From the repository root, run backend tests with:

```bash
python -m pytest backend/tests
```

## Financial rules

See [docs/financial-rules.md](docs/financial-rules.md). The allocation preview currently uses a provisional fixed-first policy. Confirm the intended policy before applying it to real income. Safe-to-spend is intentionally not calculated until real account balances and commitments can be modeled.

## Security and privacy

- Keep this repository private.
- Never commit credentials, API keys, personal financial records, or local environment files.
- Use synthetic data for development and tests.
- TakaFlow does not connect to banks or payment providers in this milestone.
- Private GitHub visibility does not replace application-level security.
