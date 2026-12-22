import assert from "node:assert/strict";
import test from "node:test";
import { formatCountryName } from "@/lib/formatCountryName";

test("formatCountryName formats valid two-letter codes consistently", () => {
  assert.equal(formatCountryName("US"), "United States (US)");
  assert.equal(formatCountryName("NG"), "Nigeria (NG)");
  assert.equal(formatCountryName("GH"), "Ghana (GH)");
  assert.equal(formatCountryName("DZ"), "Algeria (DZ)");
  assert.equal(formatCountryName("ZM"), "Zambia (ZM)");
  assert.equal(formatCountryName("ng"), "Nigeria (NG)");
  assert.equal(formatCountryName("  ng  "), "Nigeria (NG)");
  assert.equal(formatCountryName("EU"), "European Union (EU)");
});

test("formatCountryName preserves unknown and invalid codes unchanged", () => {
  assert.equal(formatCountryName("XX"), "XX");
  assert.equal(formatCountryName("ZZ"), "ZZ");
  assert.equal(formatCountryName("US1"), "US1");
  assert.equal(formatCountryName("12"), "12");
  assert.equal(formatCountryName("zz"), "zz");
  assert.equal(formatCountryName(""), "Unknown");
});
