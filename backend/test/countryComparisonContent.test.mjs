import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const comparisonPage = await readFile(new URL("../../src/pages/CountryComparison/CountryComparison.jsx", import.meta.url), "utf8");
const explorePage = await readFile(new URL("../../src/pages/Explore/Explore.jsx", import.meta.url), "utf8");
const navbar = await readFile(new URL("../../src/components/Navbar.jsx", import.meta.url), "utf8");

test("public comparison and Explore surfaces contain no unsupported estimate or success claims", () => {
  const publicCopy = `${comparisonPage}\n${explorePage}\n${navbar}`.toLowerCase();
  for (const phrase of [
    "average tuition",
    "education approval",
    "approval rates",
    "visa approval rates",
    "40+ destinations",
    "10,000+ courses",
    "3,800+ universities",
    "180+ scholarships",
    "120+ verified agencies",
  ]) {
    assert.equal(publicCopy.includes(phrase.toLowerCase()), false, `Unexpected public claim: ${phrase}`);
  }
});

test("comparison labels explain counts are FuturePath listings rather than national totals", () => {
  assert.match(comparisonPage, /Universities listed on FuturePath/);
  assert.match(comparisonPage, /Courses listed on FuturePath/);
  assert.match(comparisonPage, /Scholarships listed on FuturePath/);
  assert.match(comparisonPage, /Counts describe opportunities listed on FuturePath, not nationwide totals/);
  assert.match(explorePage, /Counts are not nationwide totals/);
});

test("comparison cancels superseded requests and ignores stale responses", () => {
  assert.match(comparisonPage, /new AbortController\(\)/);
  assert.match(comparisonPage, /if \(!active\) return/);
  assert.match(comparisonPage, /controller\.abort\(\)/);
});
