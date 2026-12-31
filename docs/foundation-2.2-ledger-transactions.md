# Foundation 2.2: Ledger-backed transactions and activity

## Delivery scope

Foundation 2.2 moves transaction entry and transaction reporting onto the v2 double-entry ledger. The original schema-v1 BDT workspace remains in IndexedDB for budgets, savings goals and backwards-compatible backups during this transition.

## Transaction behavior

- Income and expense entries must use an active asset or liability account.
- The amount is entered in the selected account's currency and stored as integer minor units.
- If the account currency differs from the workspace ledger currency, the user must enter a positive, dated manual exchange-rate quote.
- The transaction journal posts against a category income/expense account and the selected asset/liability account.
- Every journal entry balances in the workspace functional currency.
- The original amount and currency remain available for display and CSV export alongside the functional-currency valuation.
- Categories are represented by deterministic, currency-aware ledger accounts. Existing category accounts are reused.
- Account balance changes are calculated from postings, not from a separate mutable balance field.

## Corrections and history

Posted transactions are not overwritten or physically deleted.

- Editing adds a reversal entry and a replacement transaction entry.
- Removing a transaction adds a reversal entry.
- The original entry and its exchange-rate quote remain in the ledger for audit history.
- The active Transactions view hides reversed versions and shows only the current unreversed version.
- A reversal is dated on the day the correction is made.

## Legacy data import

The Transactions page provides an explicit copy operation from the original v1 workspace into an existing BDT ledger.

- It merges the imported account/category records with accounts already created by the user.
- It imports legacy transactions, budgets and goals while retaining their original metadata.
- It does not overwrite or delete the original v1 workspace.
- The imported historical net cash-flow account remains unreconciled and must not be mistaken for an actual bank/cash balance.
- A BDT-only workspace cannot be imported into a non-BDT functional ledger without a separately reviewed historical conversion workflow.

## Dashboard and reports

- The overview cash-flow metrics and chart use functional-currency valuations from the ledger.
- Recent activity displays the original account currency.
- Reports use the ledger's functional currency and posted transaction activity.
- Transaction CSV export includes original amount/currency and functional valuation/currency.

## Transitional pages

Budgets and savings goals still use the original BDT workspace in this milestone. Budgets use the new ledger only when the ledger functional currency is BDT; for non-BDT workspaces the budget page clearly states that the BDT-only planning data is not converted. Goal balances remain in the legacy BDT model until the next milestone.

The Settings JSON backup is still the schema-v1 legacy workspace backup. The Accounts and Transactions pages provide schema-v2 ledger backup/restore. Export both files until a combined schema-v3 backup is implemented.

## Not included

- Full multi-currency budgets and goal accounts.
- Linking goal contributions to real account transfers.
- A unified schema-v3 backup/restore of both stores.
- Historical FX providers or automatic quotes.
- Bank statement imports or automated reconciliation.
- Cloud sync, authentication or multi-device support.
- Public hosting or Pages deployment.

## Review checklist

1. Verify asset and liability signs for income and expense posting.
2. Verify tiny foreign amounts that round to zero are rejected instead of producing an invalid zero posting.
3. Verify repeated corrections reverse only the latest unreversed version.
4. Verify imported v1 records merge with accounts already created by a user.
5. Export both legacy and ledger backups before testing destructive restore/clear operations.
6. Test date and rate handling for transactions entered in prior periods.
