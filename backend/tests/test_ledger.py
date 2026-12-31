import pytest

from app.domain.currencies import convert_minor_units, get_currency
from app.domain.ledger import (
    ExchangeRateQuote,
    JournalEntry,
    LedgerAccount,
    LedgerPosting,
    build_transfer_entry,
    calculate_account_balance_minor,
    validate_journal_entry,
)


def account(account_id: str, currency: str, kind: str) -> LedgerAccount:
    return LedgerAccount(
        id=account_id,
        name=account_id,
        currency_code=currency,
        account_type=kind,  # type: ignore[arg-type]
    )


def test_currency_registry_supports_zero_two_and_three_decimal_currencies() -> None:
    assert get_currency("BDT").minor_units == 2
    assert get_currency("JPY").minor_units == 0
    assert get_currency("KWD").minor_units == 3
    with pytest.raises(ValueError, match="Unsupported currency"):
        get_currency("XXX")


def test_conversion_uses_integer_arithmetic_and_target_precision() -> None:
    assert convert_minor_units(100, "USD", "BDT", 122, 1) == 12_200
    assert convert_minor_units(100, "USD", "JPY", 150, 1) == 150
    assert convert_minor_units(100, "USD", "BDT", 1, 200) == 1
    assert convert_minor_units(-100, "USD", "BDT", 122, 1) == -12_200


def test_conversion_rejects_boolean_and_invalid_rates() -> None:
    with pytest.raises(ValueError):
        convert_minor_units(True, "USD", "BDT", 122, 1)
    with pytest.raises(ValueError):
        convert_minor_units(100, "USD", "BDT", 0, 1)


def test_conversion_rejects_values_outside_the_frontend_safe_integer_range() -> None:
    with pytest.raises(ValueError, match="safe integer"):
        convert_minor_units(9_007_199_254_740_992, "USD", "BDT", 122, 1)


def test_transfer_builds_balanced_cross_currency_journal() -> None:
    source = account("cash-usd", "USD", "asset")
    destination = account("wallet-eur", "EUR", "asset")
    fx = account("fx-adjustment", "BDT", "expense")
    usd_rate = ExchangeRateQuote("usd-bdt", "USD", "BDT", 122, 1, "2026-12-30", "manual")
    eur_rate = ExchangeRateQuote("eur-bdt", "EUR", "BDT", 135, 1, "2026-12-30", "manual")

    entry = build_transfer_entry(
        entry_id="transfer-1",
        occurred_on="2026-12-31",
        description="Move USD into EUR wallet",
        functional_currency_code="BDT",
        source_account=source,
        destination_account=destination,
        source_amount_minor=10_000,
        destination_amount_minor=9_000,
        source_rate=usd_rate,
        destination_rate=eur_rate,
        fx_adjustment_account=fx,
    )

    assert entry.postings == (
        LedgerPosting("cash-usd", -10_000, -1_220_000),
        LedgerPosting("wallet-eur", 9_000, 1_215_000),
        LedgerPosting("fx-adjustment", 5_000, 5_000),
    )
    assert sum(item.functional_amount_minor for item in entry.postings) == 0
    assert entry.exchange_rate_quote_ids == ("usd-bdt", "eur-bdt")


def test_same_value_transfer_has_no_fx_adjustment_line() -> None:
    source = account("cash-bdt", "BDT", "asset")
    destination = account("bank-bdt", "BDT", "asset")
    fx = account("fx-adjustment", "BDT", "expense")
    source_rate = ExchangeRateQuote("bdt-1", "BDT", "BDT", 1, 1, "2026-12-30", "identity")
    destination_rate = ExchangeRateQuote("bdt-2", "BDT", "BDT", 1, 1, "2026-12-30", "identity")

    entry = build_transfer_entry(
        entry_id="transfer-2",
        occurred_on="2026-12-31",
        description="Move between BDT accounts",
        functional_currency_code="BDT",
        source_account=source,
        destination_account=destination,
        source_amount_minor=25_000,
        destination_amount_minor=25_000,
        source_rate=source_rate,
        destination_rate=destination_rate,
        fx_adjustment_account=fx,
    )

    assert len(entry.postings) == 2


def test_journal_entry_rejects_unbalanced_or_unknown_postings() -> None:
    cash = account("cash", "BDT", "asset")
    expense = account("expense", "BDT", "expense")
    unbalanced = JournalEntry(
        id="bad",
        occurred_on="2026-12-31",
        description="Bad journal",
        functional_currency_code="BDT",
        postings=(
            LedgerPosting("cash", 100, 100),
            LedgerPosting("expense", -90, -90),
        ),
    )

    with pytest.raises(ValueError, match="not balanced"):
        validate_journal_entry(unbalanced, {"cash": cash, "expense": expense})

    missing = JournalEntry(
        id="missing",
        occurred_on="2026-12-31",
        description="Missing account",
        functional_currency_code="BDT",
        postings=(
            LedgerPosting("unknown", 100, 100),
            LedgerPosting("expense", -100, -100),
        ),
    )
    with pytest.raises(ValueError, match="unknown account"):
        validate_journal_entry(missing, {"expense": expense})


def test_quote_must_not_be_from_after_the_transaction() -> None:
    with pytest.raises(ValueError, match="on or before"):
        build_transfer_entry(
            entry_id="future-transfer",
            occurred_on="2026-12-30",
            description="Future quote",
            functional_currency_code="BDT",
            source_account=account("cash-usd", "USD", "asset"),
            destination_account=account("wallet-eur", "EUR", "asset"),
            source_amount_minor=100,
            destination_amount_minor=100,
            source_rate=ExchangeRateQuote("usd", "USD", "BDT", 122, 1, "2026-12-31", "manual"),
            destination_rate=ExchangeRateQuote("eur", "EUR", "BDT", 135, 1, "2026-12-29", "manual"),
            fx_adjustment_account=account("fx", "BDT", "expense"),
        )


def test_account_balances_use_account_normal_balance() -> None:
    cash = account("cash", "BDT", "asset")
    income = account("income", "BDT", "income")
    entry = JournalEntry(
        id="income-1",
        occurred_on="2026-12-31",
        description="Income",
        functional_currency_code="BDT",
        postings=(
            LedgerPosting("cash", 12_500, 12_500),
            LedgerPosting("income", -12_500, -12_500),
        ),
    )

    assert calculate_account_balance_minor(cash, [entry]) == 12_500
    assert calculate_account_balance_minor(income, [entry]) == 12_500
