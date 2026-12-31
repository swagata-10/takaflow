from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Literal, Mapping

from app.domain.currencies import MAX_SAFE_INTEGER, convert_minor_units, get_currency

AccountType = Literal["asset", "liability", "equity", "income", "expense"]
EntryType = Literal["transaction", "transfer", "opening_balance", "adjustment"]


@dataclass(frozen=True, slots=True)
class LedgerAccount:
    id: str
    name: str
    currency_code: str
    account_type: AccountType
    active: bool = True
    reconciliation_required: bool = False


@dataclass(frozen=True, slots=True)
class ExchangeRateQuote:
    id: str
    base_currency_code: str
    quote_currency_code: str
    rate_numerator: int
    rate_denominator: int
    effective_at: str
    source: str


@dataclass(frozen=True, slots=True)
class LedgerPosting:
    account_id: str
    # Signed debit convention: debits are positive and credits are negative.
    amount_minor: int
    # Same posting valued in the journal's functional currency.
    functional_amount_minor: int


@dataclass(frozen=True, slots=True)
class JournalEntry:
    id: str
    occurred_on: str
    description: str
    functional_currency_code: str
    postings: tuple[LedgerPosting, ...]
    entry_type: EntryType = "transaction"
    status: Literal["posted"] = "posted"
    exchange_rate_quote_ids: tuple[str, ...] = ()


def _validate_date(value: str, label: str) -> None:
    try:
        parsed = date.fromisoformat(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{label} must be a real ISO date.") from exc
    if parsed.isoformat() != value:
        raise ValueError(f"{label} must be a real ISO date.")


def validate_journal_entry(
    entry: JournalEntry,
    accounts: Mapping[str, LedgerAccount],
) -> None:
    if not entry.id.strip() or not entry.description.strip():
        raise ValueError("Journal entries require an ID and description.")
    _validate_date(entry.occurred_on, "Journal entry date")
    get_currency(entry.functional_currency_code)

    if entry.status != "posted":
        raise ValueError("Only posted journal entries can be validated.")
    if len(entry.postings) < 2:
        raise ValueError("A journal entry requires at least two postings.")

    functional_total = 0
    for posting in entry.postings:
        account = accounts.get(posting.account_id)
        if account is None:
            raise ValueError(f"Journal entry references an unknown account: {posting.account_id}")
        get_currency(account.currency_code)
        if (
            isinstance(posting.amount_minor, bool)
            or not isinstance(posting.amount_minor, int)
            or posting.amount_minor == 0
            or abs(posting.amount_minor) > MAX_SAFE_INTEGER
        ):
            raise ValueError("Posting amounts must be non-zero safe integers.")
        if (
            isinstance(posting.functional_amount_minor, bool)
            or not isinstance(posting.functional_amount_minor, int)
            or abs(posting.functional_amount_minor) > MAX_SAFE_INTEGER
        ):
            raise ValueError("Functional posting amounts must be safe integers.")
        functional_total += posting.functional_amount_minor
        if abs(functional_total) > MAX_SAFE_INTEGER:
            raise OverflowError("Journal functional total exceeds the safe integer range.")

    if functional_total != 0:
        raise ValueError("Journal entry is not balanced in its functional currency.")


def _validate_quote(
    quote: ExchangeRateQuote,
    expected_base: str,
    expected_quote: str,
    transaction_date: str,
) -> None:
    get_currency(quote.base_currency_code)
    get_currency(quote.quote_currency_code)
    if quote.base_currency_code != expected_base or quote.quote_currency_code != expected_quote:
        raise ValueError("Exchange-rate quote currencies do not match the transfer accounts.")
    if (
        isinstance(quote.rate_numerator, bool)
        or not isinstance(quote.rate_numerator, int)
        or isinstance(quote.rate_denominator, bool)
        or not isinstance(quote.rate_denominator, int)
        or quote.rate_numerator <= 0
        or quote.rate_denominator <= 0
    ):
        raise ValueError("Exchange-rate quotes must contain a positive rational rate.")
    _validate_date(quote.effective_at, "Exchange-rate effective date")
    if quote.effective_at > transaction_date:
        raise ValueError("The exchange-rate quote must be valid on or before the transfer date.")
    if not quote.id.strip() or not quote.source.strip():
        raise ValueError("Exchange-rate quotes require an ID and a source.")


def build_transfer_entry(
    *,
    entry_id: str,
    occurred_on: str,
    description: str,
    functional_currency_code: str,
    source_account: LedgerAccount,
    destination_account: LedgerAccount,
    source_amount_minor: int,
    destination_amount_minor: int,
    source_rate: ExchangeRateQuote,
    destination_rate: ExchangeRateQuote,
    fx_adjustment_account: LedgerAccount,
) -> JournalEntry:
    """Build a balanced transfer using signed debit-positive postings.

    Any valuation difference is posted to the functional-currency FX expense
    account. The source and destination amounts remain in their own currencies.
    """
    _validate_date(occurred_on, "Transfer date")
    get_currency(functional_currency_code)
    if source_account.id == destination_account.id:
        raise ValueError("A transfer must use two different accounts.")
    if not source_account.active or not destination_account.active or not fx_adjustment_account.active:
        raise ValueError("New transfers require active accounts.")
    if fx_adjustment_account.id in (source_account.id, destination_account.id):
        raise ValueError("The FX adjustment account must be separate from both transfer accounts.")
    if (
        source_account.account_type not in ("asset", "liability")
        or destination_account.account_type not in ("asset", "liability")
    ):
        raise ValueError("Transfers must move value between asset or liability accounts.")
    if (
        fx_adjustment_account.account_type != "expense"
        or fx_adjustment_account.currency_code != functional_currency_code
    ):
        raise ValueError("The FX adjustment account must be an expense account in the functional currency.")
    if (
        isinstance(source_amount_minor, bool)
        or not isinstance(source_amount_minor, int)
        or source_amount_minor <= 0
        or isinstance(destination_amount_minor, bool)
        or not isinstance(destination_amount_minor, int)
        or destination_amount_minor <= 0
    ):
        raise ValueError("Transfer amounts must be positive integers.")
    if (
        source_account.currency_code == destination_account.currency_code
        and source_amount_minor != destination_amount_minor
    ):
        raise ValueError("Same-currency transfers must use equal amounts; record fees separately.")

    _validate_quote(source_rate, source_account.currency_code, functional_currency_code, occurred_on)
    _validate_quote(destination_rate, destination_account.currency_code, functional_currency_code, occurred_on)

    source_functional = convert_minor_units(
        source_amount_minor,
        source_account.currency_code,
        functional_currency_code,
        source_rate.rate_numerator,
        source_rate.rate_denominator,
    )
    destination_functional = convert_minor_units(
        destination_amount_minor,
        destination_account.currency_code,
        functional_currency_code,
        destination_rate.rate_numerator,
        destination_rate.rate_denominator,
    )
    fx_adjustment = source_functional - destination_functional

    postings = [
        LedgerPosting(source_account.id, -source_amount_minor, -source_functional),
        LedgerPosting(destination_account.id, destination_amount_minor, destination_functional),
    ]
    if fx_adjustment != 0:
        postings.append(LedgerPosting(fx_adjustment_account.id, fx_adjustment, fx_adjustment))

    entry = JournalEntry(
        id=entry_id,
        occurred_on=occurred_on,
        description=description,
        functional_currency_code=functional_currency_code,
        postings=tuple(postings),
        entry_type="transfer",
        exchange_rate_quote_ids=(source_rate.id, destination_rate.id),
    )
    validate_journal_entry(
        entry,
        {
            source_account.id: source_account,
            destination_account.id: destination_account,
            fx_adjustment_account.id: fx_adjustment_account,
        },
    )
    return entry


def calculate_account_balance_minor(
    account: LedgerAccount,
    entries: tuple[JournalEntry, ...] | list[JournalEntry],
) -> int:
    """Return the balance in the account currency using its normal balance side."""
    signed_total = sum(
        posting.amount_minor
        for entry in entries
        if entry.status == "posted"
        for posting in entry.postings
        if posting.account_id == account.id
    )
    balance = signed_total if account.account_type in ("asset", "expense") else -signed_total
    if abs(balance) > MAX_SAFE_INTEGER:
        raise OverflowError("Account balance exceeds the safe integer range.")
    return balance
