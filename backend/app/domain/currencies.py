from __future__ import annotations

from dataclasses import dataclass


MAX_SAFE_INTEGER = 9_007_199_254_740_991


@dataclass(frozen=True, slots=True)
class Currency:
    code: str
    minor_units: int


# Explicit ISO 4217 currency metadata for the initial multi-currency release.
# Extend this registry only after checking authoritative ISO minor-unit data.
_CURRENCY_MINOR_UNITS: dict[str, int] = {
    "AED": 2, "AUD": 2, "BDT": 2, "BHD": 3, "BRL": 2, "CAD": 2,
    "CHF": 2, "CLP": 0, "CNY": 2, "CZK": 2, "DKK": 2, "EUR": 2,
    "GBP": 2, "HKD": 2, "HUF": 2, "IDR": 2, "ILS": 2, "INR": 2,
    "IQD": 3, "ISK": 0, "JOD": 3, "JPY": 0, "KHR": 2, "KRW": 0,
    "KWD": 3, "LAK": 2, "LKR": 2, "LYD": 3, "MMK": 2, "MXN": 2,
    "MYR": 2, "NOK": 2, "NPR": 2, "NZD": 2, "OMR": 3, "PHP": 2,
    "PKR": 2, "PLN": 2, "RON": 2, "RSD": 2, "RUB": 2, "SAR": 2,
    "SEK": 2, "SGD": 2, "THB": 2, "TND": 3, "TRY": 2, "TWD": 2,
    "UAH": 2, "USD": 2, "VND": 0, "XAF": 0, "XOF": 0, "XPF": 0,
    "ZAR": 2,
}


def get_currency(code: str) -> Currency:
    normalized = code.strip().upper()
    try:
        return Currency(code=normalized, minor_units=_CURRENCY_MINOR_UNITS[normalized])
    except (KeyError, AttributeError) as exc:
        raise ValueError(f"Unsupported currency code: {normalized}") from exc


def convert_minor_units(
    amount_minor: int,
    base_currency_code: str,
    quote_currency_code: str,
    rate_numerator: int,
    rate_denominator: int,
) -> int:
    """Convert minor units using an exact rational rate and round half up.

    The rate means quote major units per one base major unit. No binary
    floating-point arithmetic is used.
    """
    if isinstance(amount_minor, bool) or not isinstance(amount_minor, int):
        raise ValueError("The source amount must be an integer number of minor units.")
    if abs(amount_minor) > MAX_SAFE_INTEGER:
        raise ValueError("The source amount exceeds the safe integer range.")
    if (
        isinstance(rate_numerator, bool)
        or not isinstance(rate_numerator, int)
        or isinstance(rate_denominator, bool)
        or not isinstance(rate_denominator, int)
        or rate_numerator <= 0
        or rate_denominator <= 0
        or rate_numerator > MAX_SAFE_INTEGER
        or rate_denominator > MAX_SAFE_INTEGER
    ):
        raise ValueError("Exchange rates must be positive safe integers.")

    base = get_currency(base_currency_code)
    quote = get_currency(quote_currency_code)
    numerator = amount_minor * rate_numerator * (10 ** quote.minor_units)
    denominator = rate_denominator * (10 ** base.minor_units)
    sign = -1 if numerator < 0 else 1
    quotient, remainder = divmod(abs(numerator), denominator)
    if remainder * 2 >= denominator:
        quotient += 1
    result = sign * quotient
    if abs(result) > MAX_SAFE_INTEGER:
        raise OverflowError("The converted amount exceeds the safe integer range.")
    return result
