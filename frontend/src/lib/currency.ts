export type CurrencyMetadata = {
  code: string;
  name: string;
  minorUnits: 0 | 2 | 3;
  symbol: string;
};

const CURRENCY_LIST: readonly CurrencyMetadata[] = [
  { code: "BDT", name: "Bangladeshi taka", minorUnits: 2, symbol: "৳" },
  { code: "USD", name: "US dollar", minorUnits: 2, symbol: "$" },
  { code: "EUR", name: "Euro", minorUnits: 2, symbol: "€" },
  { code: "GBP", name: "Pound sterling", minorUnits: 2, symbol: "£" },
  { code: "JPY", name: "Japanese yen", minorUnits: 0, symbol: "¥" },
  { code: "KHR", name: "Cambodian riel", minorUnits: 2, symbol: "៛" },
  { code: "KWD", name: "Kuwaiti dinar", minorUnits: 3, symbol: "KD" },
  { code: "BHD", name: "Bahraini dinar", minorUnits: 3, symbol: "BD" },
  { code: "OMR", name: "Omani rial", minorUnits: 3, symbol: "OMR" },
  { code: "JOD", name: "Jordanian dinar", minorUnits: 3, symbol: "JD" },
  { code: "INR", name: "Indian rupee", minorUnits: 2, symbol: "₹" },
  { code: "PKR", name: "Pakistani rupee", minorUnits: 2, symbol: "₨" },
  { code: "NPR", name: "Nepalese rupee", minorUnits: 2, symbol: "रू" },
  { code: "CNY", name: "Chinese yuan", minorUnits: 2, symbol: "¥" },
  { code: "SGD", name: "Singapore dollar", minorUnits: 2, symbol: "S$" },
  { code: "MYR", name: "Malaysian ringgit", minorUnits: 2, symbol: "RM" },
  { code: "AED", name: "UAE dirham", minorUnits: 2, symbol: "د.إ" },
  { code: "SAR", name: "Saudi riyal", minorUnits: 2, symbol: "ر.س" },
  { code: "THB", name: "Thai baht", minorUnits: 2, symbol: "฿" },
  { code: "KRW", name: "South Korean won", minorUnits: 0, symbol: "₩" },
  { code: "CAD", name: "Canadian dollar", minorUnits: 2, symbol: "CA$" },
  { code: "AUD", name: "Australian dollar", minorUnits: 2, symbol: "A$" },
  { code: "CHF", name: "Swiss franc", minorUnits: 2, symbol: "CHF" },
  { code: "SEK", name: "Swedish krona", minorUnits: 2, symbol: "kr" },
  { code: "NOK", name: "Norwegian krone", minorUnits: 2, symbol: "kr" },
  { code: "DKK", name: "Danish krone", minorUnits: 2, symbol: "kr" },
  { code: "NZD", name: "New Zealand dollar", minorUnits: 2, symbol: "NZ$" },
  { code: "HKD", name: "Hong Kong dollar", minorUnits: 2, symbol: "HK$" },
  { code: "IDR", name: "Indonesian rupiah", minorUnits: 2, symbol: "Rp" },
  { code: "VND", name: "Vietnamese đồng", minorUnits: 0, symbol: "₫" },
  { code: "CLP", name: "Chilean peso", minorUnits: 0, symbol: "$" },
  { code: "XOF", name: "West African CFA franc", minorUnits: 0, symbol: "CFA" },
  { code: "XAF", name: "Central African CFA franc", minorUnits: 0, symbol: "FCFA" },
  { code: "XPF", name: "CFP franc", minorUnits: 0, symbol: "₣" },
  { code: "RUB", name: "Russian ruble", minorUnits: 2, symbol: "₽" },
  { code: "TRY", name: "Turkish lira", minorUnits: 2, symbol: "₺" },
  { code: "ZAR", name: "South African rand", minorUnits: 2, symbol: "R" },
  { code: "BRL", name: "Brazilian real", minorUnits: 2, symbol: "R$" },
  { code: "MXN", name: "Mexican peso", minorUnits: 2, symbol: "$" },
  { code: "PHP", name: "Philippine peso", minorUnits: 2, symbol: "₱" },
  { code: "LAK", name: "Lao kip", minorUnits: 2, symbol: "₭" },
  { code: "LKR", name: "Sri Lankan rupee", minorUnits: 2, symbol: "Rs" },
  { code: "MMK", name: "Myanmar kyat", minorUnits: 2, symbol: "K" },
  { code: "IQD", name: "Iraqi dinar", minorUnits: 3, symbol: "IQD" },
  { code: "LYD", name: "Libyan dinar", minorUnits: 3, symbol: "LD" },
  { code: "TND", name: "Tunisian dinar", minorUnits: 3, symbol: "DT" },
  { code: "ISK", name: "Icelandic króna", minorUnits: 0, symbol: "kr" },
  { code: "HUF", name: "Hungarian forint", minorUnits: 2, symbol: "Ft" },
  { code: "RSD", name: "Serbian dinar", minorUnits: 2, symbol: "дин." },
  { code: "UAH", name: "Ukrainian hryvnia", minorUnits: 2, symbol: "₴" },
  { code: "PLN", name: "Polish złoty", minorUnits: 2, symbol: "zł" },
  { code: "CZK", name: "Czech koruna", minorUnits: 2, symbol: "Kč" },
  { code: "RON", name: "Romanian leu", minorUnits: 2, symbol: "lei" },
  { code: "ILS", name: "Israeli new shekel", minorUnits: 2, symbol: "₪" },
  { code: "TWD", name: "New Taiwan dollar", minorUnits: 2, symbol: "NT$" },
] as const;

const CURRENCY_BY_CODE = new Map<string, CurrencyMetadata>(CURRENCY_LIST.map((currency) => [currency.code, currency] as const));

export type CurrencyCode = (typeof CURRENCY_LIST)[number]["code"];

export function listSupportedCurrencies(): readonly CurrencyMetadata[] {
  return CURRENCY_LIST;
}

export function getCurrencyMetadata(code: string): CurrencyMetadata {
  const normalized = code.trim().toUpperCase();
  const currency = CURRENCY_BY_CODE.get(normalized);
  if (!currency) throw new RangeError("Unsupported currency code: " + normalized);
  return currency;
}

export function minorUnitFactor(code: string): bigint {
  return 10n ** BigInt(getCurrencyMetadata(code).minorUnits);
}

export function parseAmountToMinorUnits(value: string, currencyCode: string): number | null {
  const currency = getCurrencyMetadata(currencyCode);
  const input = value.trim();
  const decimalPart = currency.minorUnits === 0
    ? ""
    : "(?:\\.(\\d{1," + currency.minorUnits + "}))?";
  const pattern = new RegExp("^(0|[1-9]\\d*)" + decimalPart + "$");
  const match = pattern.exec(input);
  if (!match) return null;

  const whole = BigInt(match[1]);
  const fractionText = currency.minorUnits === 0
    ? ""
    : (match[2] ?? "").padEnd(currency.minorUnits, "0");
  const fraction = fractionText === "" ? 0n : BigInt(fractionText);
  const amountMinor = whole * minorUnitFactor(currencyCode) + fraction;

  if (amountMinor <= 0n || amountMinor > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(amountMinor);
}

export function formatMinorUnits(
  amountMinor: number,
  currencyCode: string,
  locale = "en-BD",
): string {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new RangeError("Money must be represented as a safe integer number of minor units.");
  }

  const currency = getCurrencyMetadata(currencyCode);
  const factor = minorUnitFactor(currencyCode);
  const absolute = BigInt(Math.abs(amountMinor));
  const whole = absolute / factor;
  const fraction = absolute % factor;
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currency.code,
    minimumFractionDigits: currency.minorUnits,
    maximumFractionDigits: currency.minorUnits,
  });
  const parts = formatter.formatToParts(
    amountMinor < 0 ? -(whole === 0n ? 1n : whole) : whole,
  );
  const localizedZero = new Intl.NumberFormat(locale, {
    useGrouping: false,
    maximumFractionDigits: 0,
  }).format(0);
  const localizedFraction = currency.minorUnits === 0
    ? ""
    : new Intl.NumberFormat(locale, {
        useGrouping: false,
        minimumIntegerDigits: currency.minorUnits,
        maximumFractionDigits: 0,
      }).format(Number(fraction));

  let replacedZeroInteger = false;
  return parts.map((part) => {
    if (part.type === "integer" && whole === 0n && !replacedZeroInteger) {
      replacedZeroInteger = true;
      return localizedZero;
    }
    if (part.type === "fraction") return localizedFraction;
    return part.value;
  }).join("");
}

export function convertMinorUnits(
  amountMinor: number,
  baseCurrencyCode: string,
  quoteCurrencyCode: string,
  rateNumerator: number,
  rateDenominator: number,
): number {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new RangeError("The source amount must be a safe integer number of minor units.");
  }
  if (
    !Number.isSafeInteger(rateNumerator) ||
    !Number.isSafeInteger(rateDenominator) ||
    rateNumerator <= 0 ||
    rateDenominator <= 0
  ) {
    throw new RangeError("Exchange rates must be positive safe integers.");
  }

  const baseFactor = minorUnitFactor(baseCurrencyCode);
  const quoteFactor = minorUnitFactor(quoteCurrencyCode);
  const numerator = BigInt(amountMinor) * BigInt(rateNumerator) * quoteFactor;
  const denominator = BigInt(rateDenominator) * baseFactor;
  const sign = numerator < 0n ? -1n : 1n;
  const absoluteNumerator = numerator < 0n ? -numerator : numerator;
  let rounded = absoluteNumerator / denominator;
  const remainder = absoluteNumerator % denominator;
  if (remainder * 2n >= denominator) rounded += 1n;
  const result = rounded * sign;

  if (result > BigInt(Number.MAX_SAFE_INTEGER) || result < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError("The converted amount exceeds the safe integer range.");
  }
  return Number(result);
}
