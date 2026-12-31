# Foundation 2.3: Planning engine, full backup and installable PWA

## Planning engine

Budgets and savings goals are stored in the schema-v2 financial ledger.

### Budgets
- Every budget is denominated in the workspace functional currency.
- Spending is calculated from posted expense journal transactions for the selected category and month.
- Editing an existing category/month updates the existing budget rather than creating a duplicate.
- A change to the functional currency is blocked once accounts, entries, budgets or goals exist.

### Savings goals
- Each new goal receives its own asset reserve account in the goal currency.
- Deposits and withdrawals are account-to-account transfers, not income or expenses.
- The source account and goal reserve retain their own currencies; manual dated FX quotes value both sides in the functional currency.
- FX valuation differences are posted to the existing adjustment account.
- Goal progress is calculated from the reserve-account ledger balance, not from a mutable progress counter.
- A legacy v1 goal's former saved amount is retained as a historical, unlinked figure. Linking it creates a zero-balance reserve account; it does not invent an asset balance.
- Goal withdrawals and deposits are checked against available account balances.
- A goal reserve is excluded from the normal account picker so users cannot accidentally post ordinary spending directly against it.

## Unified backup schema v3

A single JSON file stores:
- The original schema-v1 compatibility workspace.
- The complete schema-v2 financial ledger, including accounts, entries, exchange rates, reconciliations, budgets and goals.

Restore validates both workspaces before opening a single IndexedDB read/write transaction across both object stores. Both stores are restored together or neither is committed. Restoring a backup with no ledger removes the stored ledger key while preserving the imported legacy workspace.

Older schema-v1 and schema-v2 backups remain supported by their existing import flows.

## Installable PWA

The frontend now includes:
- A web app manifest with standalone display mode and Android/iOS app metadata.
- 192px and 512px PNG icons plus a vector icon.
- A service worker that precaches the complete Vite asset graph during installation, including hashed entry chunks, imported chunks, stylesheets and static assets.
- An offline navigation fallback to the cached application shell.
- An install prompt for browsers that expose the install event.
- iOS Safari instructions for Share → Add to Home Screen.
- Responsive layout and existing mobile navigation.

TakaFlow remains local-first. The service worker caches application code; personal financial records remain in IndexedDB on the device and are not uploaded to GitHub Pages.

### Development and local checks
The ordinary Vite development server uses the root base path. The service worker is registered only in production builds.

### GitHub Pages project deployment
The deployment workflow builds with VITE_BASE_PATH=/takaflow/ and targets the project-site URL:

https://swagata-10.github.io/takaflow/

No custom domain is required.

GitHub Free provides Pages for public repositories. This repository is currently private, so the deployment job is intentionally skipped until the owner chooses to make the repository public (or enables Pages under an eligible paid plan). Repository visibility is never changed automatically.

After public visibility and Pages permissions are configured, a push to main or a manual workflow dispatch will build and deploy the PWA.

### Installing on a phone after deployment
- Android: open the published HTTPS URL in a supported browser, then use the browser's Install app / Add to Home Screen prompt.
- iPhone/iPad: open the HTTPS URL in Safari, tap Share, then Add to Home Screen.

This is an installable web app, not a native APK or App Store package. The first successful online installation precaches the application shell and complete built asset graph. Wait for service-worker installation to finish before testing offline launch; no second online visit is required. Data remains local to the browser profile; use the full schema-v3 backup when moving devices.

## Review checklist
1. Test budget spend aggregation for foreign-currency transactions converted to the functional currency.
2. Test goal deposits and withdrawals in same-currency and cross-currency cases.
3. Test rejection of deposits/withdrawals exceeding recorded available balances.
4. Test that legacy saved goal amounts are preserved as historical figures and never fabricated into account balances.
5. Test schema-v3 backup restore with both stores, legacy-only data, corrupted legacy data and corrupted ledger data.
6. Test restore atomicity by forcing a transaction abort.
7. Test the PWA from a production build under both / and /takaflow/ base paths.
8. Test initial online installation, confirm the service worker completes precaching, then disable networking and reload the app.
