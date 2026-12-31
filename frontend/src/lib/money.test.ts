import { describe, expect, it } from "vitest";
import { formatMoney, parseMoneyToPoisha } from "./money";

describe("parseMoneyToPoisha", () => {
  it("converts taka to integer poisha", () => {
    expect(parseMoneyToPoisha("125")).toBe(12500);
    expect(parseMoneyToPoisha("125.5")).toBe(12550);
    expect(parseMoneyToPoisha("125.09")).toBe(12509);
  });

  it("rejects malformed, negative, zero, and unsafe amounts", () => {
    expect(parseMoneyToPoisha("")).toBeNull();
    expect(parseMoneyToPoisha("1.234")).toBeNull();
    expect(parseMoneyToPoisha("-10")).toBeNull();
    expect(parseMoneyToPoisha("0")).toBeNull();
    expect(parseMoneyToPoisha("90071992547410")).toBeNull();
  });
});

describe("formatMoney", () => {
  it("formats poisha as BDT", () => {
    expect(formatMoney(12550)).toContain("125.5");
  });

  it("rejects unsafe numeric money values", () => {
    expect(() => formatMoney(Number.NaN)).toThrow(RangeError);
  });
});
