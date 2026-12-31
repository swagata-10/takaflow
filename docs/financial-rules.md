# Financial rules: initial proposal

## Monetary representation

The backend represents BDT in integer poisha. One taka is 100 poisha. Binary floating-point values must not be used for money arithmetic.

## Allocation preview policy (provisional)

The first allocation preview service uses this explicit, provisional rule:

1. Fixed-amount rules are reserved first.
2. Percentage rules apply to the income remaining after fixed reservations.
3. Percentages are expressed in basis points: 10,000 basis points = 100%.
4. The sum of percentage rules cannot exceed 100%.
5. Each percentage result is rounded down to a whole poisha. Any remainder stays unallocated.
6. Fixed reservations cannot exceed the supplied income.

This is a deterministic starting contract for tests, not a claim that this is the user's preferred budgeting policy. Confirm the desired allocation semantics before connecting this service to real income or persisted financial records.

## Safe-to-spend

Safe-to-spend is deliberately not implemented yet. It must not be calculated from a single headline balance. Its future definition needs explicit treatment of account availability, pending transactions, protected buckets, upcoming bills, budget reservations, and timing.

## Actuals and projections

Actual transactions must remain distinguishable from forecasts. Forecasts must never silently alter balances or transaction history.
