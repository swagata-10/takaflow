# TakaFlow financial model v2

## Scope

This milestone establishes a currency-aware financial domain and an explicit migration path from the current BDT-only workspace. It is domain foundation work, not yet an account-management UI, database migration, cloud-sync implementation, or production financial service.

## Currency policy

- Store monetary amounts as integer minor units.
- Currency precision comes from an explicit ISO 4217 registry; do not assume every currency has two decimal places.
- The initial registry includes commonly used currencies and examples with zero and three minor units. Unsupported codes are rejected rather than guessed.
- Each workspace chooses a **ledger currency** at creation. This is the stable functional currency used to balance each journal entry.
- The **display currency** is a presentation preference and may change without rewriting historical ledger entries.
- Any change to ledger currency after posting entries requires a deliberate migration/revaluation procedure. It must never happen as a settings-only toggle.
- Exchange rates are stored as exact rational values with base currency, quote currency, effective date, source, and a stable identifier.
- Conversion uses integer arithmetic and rounds half up to the target currency's minor unit. No binary floating-point values are used for stored financial amounts.

## Ledger conventions

Each journal entry contains at least two postings and balances in its functional currency.

- Debits are positive.
- Credits are negative.
- Asset and expense accounts have debit-normal balances.
- Liability, equity, and income accounts have credit-normal balances.
- Every posting's amount is denominated in its ledger account's currency.
- Every posting also carries a functional-currency valuation so mixed-currency journal entries can balance.
- Posting amounts for different account currencies must not be added together directly.
- A transfer between owned accounts is not income or expense.
- Cross-currency valuation differences are posted to a dedicated FX adjustment expense account. Fees should be represented as separate expense postings in a later transaction workflow.
- Posted entries are immutable in principle. Corrections should use reversal and replacement entries, with an audit trail.

The initial domain helper validates journal balance and constructs transfers. It does not yet provide a full accounting policy for every asset/liability/contra-account combination, nor does it persist entries.

## Transfer example

A user transfers USD 100.00 from a USD cash account into a EUR wallet, receiving EUR 90.00. The workspace ledger currency is BDT.

At illustrative manual rates of USD 1 = BDT 122 and EUR 1 = BDT 135:

- USD source credit: -USD 100.00, valued at -BDT 12,200.00.
- EUR destination debit: +EUR 90.00, valued at +BDT 12,150.00.
- FX adjustment debit: +BDT 50.00.
- Functional-currency total: zero.

The FX adjustment is an accounting valuation difference. It is not a bank fee unless the user records an actual fee separately.

## V1 migration

The frontend migration helper converts a validated schema-v1 backup into an in-memory schema-v2 model:

- Existing amountPoisha values become BDT minor units without numeric conversion.
- Income and expense records become balanced journal entries.
- Category accounts are created for historical income and expense categories.
- Payment method, note, category, title, original transaction ID and direction are retained as legacy metadata.
- One Imported balance (unreconciled) BDT asset account receives the historical cash-flow postings.
- Budgets and goals are retained in BDT minor units.
- The imported balance is explicitly marked as requiring reconciliation. The migration does not invent an opening balance or pretend old payment-method labels were real accounts.

This helper does not yet replace IndexedDB data. Before activation in the application, implement a transactional migration flow that:

1. Exports or snapshots the current v1 workspace.
2. Validates and converts the entire workspace in memory.
3. Writes the v2 record atomically to a new IndexedDB key or object store.
4. Re-reads and validates the v2 record.
5. Marks the migration complete only after the verification succeeds.
6. Keeps the original v1 snapshot until the user confirms the migrated workspace is correct.

## Current limitations

- The frontend's visible forms and reports still use the v1 BDT transaction model.
- The new ledger and currency utilities are not yet wired into those screens.
- The backend contains matching domain calculations but is not a persistent multi-user API.
- Account opening balances, reconciliation workflows, fees, reversals, and the full tax/contra-account policy still need implementation.
- There is no automatic rate provider. Manual, dated quotes are supported by the domain model.
- This domain milestone does not enable cloud synchronization or public hosting.
