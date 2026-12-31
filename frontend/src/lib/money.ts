export function formatMoney(amountPoisha: number, compact = false): string {
  if (!Number.isSafeInteger(amountPoisha)) {
    throw new RangeError("Money must be supplied as a safe integer number of poisha.");
  }

  return new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    notation: compact ? "compact" : "standard",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amountPoisha / 100);
}

export function parseMoneyToPoisha(value: string): number | null {
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;

  const wholeTaka = Number(match[1]);
  const fractionalPoisha = Number((match[2] ?? "").padEnd(2, "0") || "0");
  const totalPoisha = wholeTaka * 100 + fractionalPoisha;

  if (!Number.isSafeInteger(totalPoisha) || totalPoisha <= 0) return null;
  return totalPoisha;
}
