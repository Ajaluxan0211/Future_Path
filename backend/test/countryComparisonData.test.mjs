import test from "node:test";
import assert from "node:assert/strict";
import { formatCatalogCount } from "../../src/pages/CountryComparison/countryComparisonData.mjs";

test("catalog count formatting distinguishes an actual zero from unavailable data", () => {
  assert.equal(formatCatalogCount(0), "0 listed");
  assert.equal(formatCatalogCount(12), "12 listed");
  assert.equal(formatCatalogCount(null), "Unavailable");
  assert.equal(formatCatalogCount(undefined), "Unavailable");
  assert.equal(formatCatalogCount("0"), "Unavailable");
  assert.equal(formatCatalogCount(-1), "Unavailable");
  assert.equal(formatCatalogCount(Number.POSITIVE_INFINITY), "Unavailable");
});
