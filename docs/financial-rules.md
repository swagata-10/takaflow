# Financial rules

## Monetary representation

BDT input is parsed into integer poisha. One taka is 100 poisha. Decimal input is limited to two fractional digits. Zero, negative, malformed, and unsafe values are rejected for transaction amounts and budget/goal targets.

No binary floating-point value is used as the stored representation of money. Chart coordinates may use converted display values; those values are not used to calculate balances or budgets.

## Transactions

- Income and expense are separate directions.
- Every transaction has one date, category, positive amount, and payment-method label.
- Editing or deleting a transaction updates every view because dashboard totals, budget usage, and reports are derived from the same records.
- Payment-method labels such as Cash, Bank account, bKash, and Nagad are classifications only. They do not imply a verified balance at that provider.

## Budgets

- Each budget is associated with one expense category and one calendar month.
- Recorded spending is the sum of expense transactions with the same category and month.
- Remaining amount is limit minus recorded spending. It can be negative.
- Budget progress is capped visually at 100%, but the displayed percentage and over-limit amount remain visible.
- Budgets do not alter transaction records or prevent a transaction from being entered.

## Savings goals

- A goal has a target amount, optional target date, and saved amount.
- Contributions increase the saved amount. They are goal progress records, not expenses or transfers.
- Goal progress is capped visually at 100%; saved amounts may exceed the target.

## Reporting

Reports show actual user-entered transaction records for the selected calendar month. They do not infer missing data or include forecasts.

## Safe-to-spend

Safe-to-spend is intentionally not calculated. It must not be inferred from net recorded cash flow alone. A future definition needs explicit account availability, opening balances, transfers, pending transactions, upcoming bills, protected reservations, budget commitments, and timing rules.

## Allocation preview

The existing backend allocation preview uses a provisional rule:

1. Fixed-amount rules are reserved first.
2. Percentage rules apply to the income remaining after fixed reservations.
3. Percentages are expressed in basis points: 10,000 basis points = 100%.
4. The sum of percentage rules cannot exceed 100%.
5. Each percentage result is rounded down to a whole poisha. Any remainder stays unallocated.
6. Fixed reservations cannot exceed the supplied income.

This endpoint is an isolated calculation example. It is not connected to saved transactions, does not reserve funds, and must not be used with real income until the allocation semantics are confirmed.
