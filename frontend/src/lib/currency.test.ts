import { describe, expect, it } from "vitest";
import {
  convertMinorUnits,
  formatMinorUnits,
  getCurrencyMetadata,
  listSupportedCurrencies,
  parseAmountToMinorUnits,
} from "./currency";

describe("currency registry", () => {
  it("includes currencies with different minor-unit precisions", () => {
    expect(getCurrencyMetadata("BDT").minorUnits).toBe(2);
    expect(getCurrencyMetadata("JPY").minorUnits).toBe(0);
    expect(getCurrencyMetadata("KWD").minorUnits).toBe(3);
    expect(getCurrencyMetadata("KHR").minorUnits).toBe(2);
    expect(getCurrencyMetadata("LAK").minorUnits).toBe(2);
    expect(getCurrencyMetadata("MMK").minorUnits).toBe(2);
    expect(listSupportedCurrencies().length).toBeGreaterThan(30);
  });

  it("rejects unknown currency codes", () => {
    expect(() => getCurrencyMetadata("XXX")).toThrow(RangeError);
  });
});

describe("parseAmountToMinorUnits", () => {
  it("parses two-decimal and zero-decimal currencies", () => {
    expect(parseAmountToMinorUnits("125.09", "BDT")).toBe(12509);
    expect(parseAmountToMinorUnits("125", "JPY")).toBe(125);
  });

  it("supports three-decimal currencies", () => {
    expect(parseAmountToMinorUnits("12.345", "KWD")).toBe(12345);
    expect(parseAmountToMinorUnits("12.3", "KWD")).toBe(12300);
  });

  it("rejects excess precision, grouping separators, signs and zero", () => {
    expect(parseAmountToMinorUnits("1.234", "BDT")).toBeNull();
    expect(parseAmountToMinorUnits("1.0", "JPY")).toBeNull();
    expect(parseAmountToMinorUnits("1,000", "BDT")).toBeNull();
    expect(parseAmountToMinorUnits("-1", "BDT")).toBeNull();
    expect(parseAmountToMinorUnits("0", "BDT")).toBeNull();
  });

  it("rejects values outside the safe integer range", () => {
    expect(parseAmountToMinorUnits("90071992547410", "BDT")).toBeNull();
  });
});

describe("formatMinorUnits", () => {
  it("formats currencies with their own decimal precision", () => {
    expect(formatMinorUnits(12509, "BDT", "en-BD")).toContain("125.09");
    expect(formatMinorUnits(125, "JPY", "en-US")).toContain("125");
    expect(formatMinorUnits(12345, "KWD", "en-US")).toContain("12.345");
  });

  it("handles negative values and rejects unsafe numbers", () => {
    expect(formatMinorUnits(-50, "BDT", "en-US")).toContain("0.50");
    expect(() => formatMinorUnits(Number.NaN, "BDT")).toThrow(RangeError);
  });
});

describe("convertMinorUnits", () => {
  it("converts between currencies with different minor-unit precision", () => {
    expect(convertMinorUnits(100, "USD", "BDT", 122, 1)).toBe(12200);
    expect(convertMinorUnits(100, "USD", "JPY", 150, 1)).toBe(150);
  });

  it("rounds half up to the target currency's minor unit", () => {
    expect(convertMinorUnits(100, "USD", "BDT", 1, 200)).toBe(1);
  });

  it("preserves signed amounts and rejects invalid rates", () => {
    expect(convertMinorUnits(-100, "USD", "BDT", 122, 1)).toBe(-12200);
    expect(() => convertMinorUnits(100, "USD", "BDT", 0, 1)).toThrow(RangeError);
  });
});
