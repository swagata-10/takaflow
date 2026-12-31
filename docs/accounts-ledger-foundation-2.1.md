# Foundation 2.1: Accounts and persistent ledger

## Delivery scope

Foundation 2.1 introduces a working account-management area on top of the Foundation 2.0 currency-aware domain. It is intentionally separate from the existing BDT transaction workspace while the full cutover is developed and reviewed.

## User-facing features

- Create asset accounts (cash, bank, wallet, card asset) and liability accounts (credit-card debt, loans, amounts owed).
- Assign each account its own supported currency.
- Choose a workspace ledger currency before posting accounts or journal entries.
- Change the display-currency preference independently. This preference does not rewrite historical postings. Converted aggregate reporting is not yet implemented.
- Set an optional opening balance. A non-zero opening balance creates a balanced journal entry against Opening balance equity, not income.
- For an opening balance in a foreign currency, enter a dated manual rate into the workspace ledger currency.
- Record transfers between active asset/liability accounts. Transfers do not count as income or expenses.
- For transfers where account currencies differ, enter the source and destination values and the dated rates used to value each side in the functional currency.
- Record statement reconciliation snapshots. The app shows the recorded balance, statement balance and difference. A snapshot never changes ledger postings.
- Archive accounts rather than deleting them. Existing posted history remains.
- View recent journal entries and the account postings.
- Export and restore a versioned schema-v2 ledger JSON backup.

## Storage model

The IndexedDB database has been upgraded from version 1 to version 2. The existing workspace object store and current key are retained for the original BDT transaction UI. A separate ledger object store and current key hold the new schema-v2 account ledger.

This is a non-destructive database upgrade. The v1 transaction workspace is not renamed, cleared or overwritten by the new store.

## Legacy import

The Accounts page can copy the validated v1 transaction workspace into the v2 ledger when the ledger is empty.

- Existing BDT transactions are converted to balanced journal entries.
- The original payment-method, note, category, direction and transaction identifiers remain in metadata.
- Existing budgets and goals are copied and remain denominated in BDT.
- The imported historical cash-flow account is explicitly labelled unreconciled.
- Existing v1 data is not deleted or modified.

The imported cash-flow balance is a net of recorded historical movements. It is not a verified current bank, wallet or cash balance. Users should create real accounts with their actual opening balances and reconcile them before relying on account totals.

The old Transactions, Budgets, Goals and Reports pages still use the v1 workspace. The Accounts page uses the separate v2 ledger. This split is temporary and is disclosed in Settings. A later migration-and-cutover milestone will connect transaction entry and reporting to the ledger and retire the duplicate v1 data path only after a verified transactional migration.

## Accounting behavior

- Debits are positive and credits are negative.
- Asset and expense accounts have debit-normal balances.
- Liability, equity and income accounts have credit-normal balances.
- Each posting stores an account-currency amount and a functional-currency valuation.
- Journal entries must balance in the workspace ledger currency.
- Each account has one currency. An account's currency cannot be changed after creation.
- Same-currency transfers must have equal source and destination amounts. Fees should be entered as separate expense transactions in a future transaction workflow.
- Cross-currency valuation differences are posted to the foreign-exchange adjustment expense account. The detailed policy for gains, losses, rate spreads and fees requires further accounting review.
- Reconciliation snapshots record differences without automatically posting adjustments.

## Backups

The schema-v2 ledger backup is a separate file from the existing schema-v1 workspace backup. It includes accounts, journal entries, dated exchange-rate quotes, reconciliation snapshots, budgets and goals. Restore validates the complete backup before replacing the v2 ledger store.

Until a future unified-backup milestone, users should export both backups to preserve both workspaces.

## Not yet included

- Full transaction forms wired to the new account ledger.
- Editing posted entries. The intended correction model is reversal plus replacement, with an audit trail.
- Reconciliation adjustment posting or bank statement import.
- Attachments, recurring transactions or scheduled entries.
- Full converted aggregate reporting in the display currency.
- Historical exchange-rate provider or automatic rate updates.
- Cloud sync, authentication or multi-device support.
- Public GitHub Pages deployment.

## Review checklist

1. Confirm opening balance signs for assets and liabilities.
2. Confirm cross-currency valuation examples with an accountant or financial-domain reviewer before relying on them for real books.
3. Test backup export/restore with large workspaces and corrupted files.
4. Confirm the v1 copy preserves every transaction, budget and goal without writing to the v1 store.
5. Test IndexedDB v1-to-v2 upgrade with existing data and another tab holding the old database connection.
6. Test reconciliation differences, overdraft balances and archived accounts.
