# Architecture notes

## Product shape

TakaFlow is an offline-first personal finance workspace. The first delivery is a responsive web application. The desktop and mobile layouts may share domain logic and components, but their navigation and information hierarchy should be designed for their respective screens.

## Current foundation

- React + TypeScript + Vite for the client.
- Tailwind CSS for utility styling, with a small set of authored design tokens.
- FastAPI for the API boundary.
- IndexedDB is the planned local persistence layer; it is not wired in yet.
- PostgreSQL is the planned synchronized persistence layer; it is not wired in yet.
- Apache ECharts is used for dashboard visualizations.
- Vitest and Pytest cover pure frontend and backend logic.

## Data flow

The UI should call feature-level services. Financial rules belong in domain services, not chart components or form handlers. API schemas validate inputs at the boundary, then translate to domain types. Persistence adapters should be replaceable so offline storage and synchronized storage do not leak into domain logic.

## Offline and synchronization strategy

The intended sequence is:
1. Persist user-authored records locally.
2. Make reads and writes work without a network connection.
3. Record pending mutations in a local outbox.
4. Synchronize queued changes when connectivity returns.
5. Add conflict detection and an explicit resolution policy before multi-device writes are enabled.

Do not claim synchronization is complete until conflict handling, retries, idempotency, and recovery have tests.

## Security boundaries

- No payment credentials or bank passwords are stored.
- Never commit real personal financial data, tokens, or environment files.
- The API must validate ownership and authorization before any multi-user or remote deployment.
- Database migrations must be additive and reviewed before destructive changes.
