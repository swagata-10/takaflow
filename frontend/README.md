# TakaFlow frontend

## Requirements

- Node.js 20.19+ or 22+
- npm

## Run locally

From this directory:

1. Install dependencies: npm install
2. Start the dev server: npm run dev
3. Run unit tests: npm run test -- --run
4. Build for production: npm run build

The current dashboard intentionally uses clearly labelled sample data. Adding a transaction changes the in-memory preview only; it is not persisted. IndexedDB, account management, and API synchronization are future milestones.
