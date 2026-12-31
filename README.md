# TakaFlow

A privacy-minded, offline-first personal finance workspace for tracking money, allocating income, planning commitments, and understanding what is safe to spend.

## Project status

**Stage:** Foundation

The application is being developed in small, testable milestones. Financial calculations are treated as domain logic and must be covered by automated tests before being trusted.

## Planned architecture

- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Backend:** Python, FastAPI
- **Synced persistence:** PostgreSQL
- **Offline persistence:** IndexedDB
- **Visualizations:** Apache ECharts
- **Testing:** Vitest, Pytest, Playwright

## Principles

1. Private repository and private-by-default data.
2. Offline use must not silently lose or overwrite local changes.
3. Store money as integer minor units (poisha) or exact decimal values, never binary floating-point.
4. Distinguish actual transactions from forecasts and projections.
5. Keep financial rules independent from UI components.
6. Test edge cases and reconciliation paths.
7. Never commit credentials, secrets, or real personal financial records.

## Repository layout

```text
frontend/   Web application
backend/    API and financial domain services
docs/       Architecture and product decisions
scripts/    Development helpers
```

## Development

See the frontend and backend READMEs for local setup instructions. Copy environment templates to local environment files and never commit those files.

## Security

This project is intended for personal financial organization. It does not connect to banks or payment providers unless a separately reviewed integration is deliberately added.
