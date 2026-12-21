import assert from "node:assert/strict";
import test, { describe } from "node:test";

import {
  absDecimalDiff,
  addDecimals,
  formatDecimal,
  formatStoredDecimal,
  maxDecimal,
  multiplyDecimals,
  oneUlp,
  parseDatabaseDecimal,
  subtractDecimals,
} from "@/lib/rates/decimal";

describe("ExactDecimal math operations", () => {
  test("addDecimals computes exact sums without floating-point errors", () => {
    const a = parseDatabaseDecimal("0.1");
    const b = parseDatabaseDecimal("0.2");
    const sum = addDecimals(a, b);
    assert.equal(formatDecimal(sum), "0.3");
  });

  test("subtractDecimals computes exact differences", () => {
    const a = parseDatabaseDecimal("100.50");
    const b = parseDatabaseDecimal("0.25");
    const diff = subtractDecimals(a, b);
    assert.equal(formatDecimal(diff), "100.25");
  });

  test("multiplyDecimals preserves exact precision with arbitrary digits", () => {
    const a = parseDatabaseDecimal("100.5");
    const b = parseDatabaseDecimal("2.5");
    const product = multiplyDecimals(a, b);
    // 100.5 * 2.5 = 251.25
    assert.equal(formatDecimal(product), "251.25");
  });

  test("multiplyDecimals handles 18-decimal numbers accurately", () => {
    const a = parseDatabaseDecimal("1.000000000000000001");
    const b = parseDatabaseDecimal("100");
    const product = multiplyDecimals(a, b);
    assert.equal(formatDecimal(product), "100.0000000000000001");
  });

  test("absDecimalDiff returns positive absolute difference regardless of operand order", () => {
    const a = parseDatabaseDecimal("10.50");
    const b = parseDatabaseDecimal("20.75");
    assert.equal(formatDecimal(absDecimalDiff(a, b)), "10.25");
    assert.equal(formatDecimal(absDecimalDiff(b, a)), "10.25");
  });

  test("oneUlp returns exact 10^-scale decimal", () => {
    assert.equal(formatDecimal(oneUlp(0)), "1");
    assert.equal(formatDecimal(oneUlp(2)), "0.01");
    assert.equal(formatDecimal(oneUlp(7)), "0.0000001");
  });

  test("maxDecimal returns the larger decimal value", () => {
    const a = parseDatabaseDecimal("3.14");
    const b = parseDatabaseDecimal("3.141");
    assert.equal(formatDecimal(maxDecimal(a, b)), "3.141");
    assert.equal(formatDecimal(maxDecimal(b, a)), "3.141");
  });

  test("formatDecimal preserves small nonzero rates without rounding to zero", () => {
    const small = parseDatabaseDecimal("0.00001234");
    assert.equal(formatDecimal(small), "0.00001234");
    assert.notEqual(formatDecimal(small), "0");

    const micro = parseDatabaseDecimal("0.000000000000000001");
    assert.equal(formatDecimal(micro), "0.000000000000000001");
  });

  test("formatDecimal formats large rates up to Decimal(38,18) boundary", () => {
    const large = parseDatabaseDecimal("999999999999.99");
    assert.equal(formatDecimal(large), "999999999999.99");

    const maxDigits = "99999999999999999999.999999999999999999";
    const extreme = parseDatabaseDecimal(maxDigits);
    assert.equal(formatDecimal(extreme), maxDigits);
  });

  test("formatDecimal does not mutate the underlying ExactDecimal", () => {
    const decimal = parseDatabaseDecimal("0.00001234");
    const coefficient = decimal.coefficient;
    const scale = decimal.scale;

    const formatted = formatDecimal(decimal);
    assert.equal(formatted, "0.00001234");
    assert.equal(decimal.coefficient, coefficient);
    assert.equal(decimal.scale, scale);
    assert.equal(Object.isFrozen(decimal), true);
  });
});

describe("formatStoredDecimal keeps small rates in plain decimal form", () => {
  test("smallest storable value stays in plain decimal form (no scientific notation)", () => {
    assert.equal(formatStoredDecimal("0.000000000000000001"), "0.000000000000000001");
  });

  test("value of 2e-8 converts to plain decimal text", () => {
    assert.equal(formatStoredDecimal("2e-8"), "0.00000002");
  });

  test("negative exponent with leading zero mantissa converts correctly", () => {
    assert.equal(formatStoredDecimal("1.5e-7"), "0.00000015");
  });

  test("large exponent-form value converts to plain decimal text", () => {
    assert.equal(formatStoredDecimal("1.23e4"), "12300");
  });

  test("zero fee stays zero in plain decimal form", () => {
    assert.equal(formatStoredDecimal("0"), "0");
    assert.equal(formatStoredDecimal("0.000000"), "0");
  });

  test("value just above 0.000001 preserves all digits", () => {
    assert.equal(formatStoredDecimal("0.000001000000000001"), "0.000001000000000001");
  });

  test("value just below 0.000001 preserves all digits", () => {
    assert.equal(formatStoredDecimal("0.000000999999999999"), "0.000000999999999999");
  });

  test("values already in plain decimal form are unchanged", () => {
    assert.equal(formatStoredDecimal("0.00000002"), "0.00000002");
    assert.equal(formatStoredDecimal("123.456"), "123.456");
    assert.equal(formatStoredDecimal("0"), "0");
  });

  test("18 decimal places are preserved", () => {
    assert.equal(formatStoredDecimal("0.123456789012345678"), "0.123456789012345678");
  });
});
