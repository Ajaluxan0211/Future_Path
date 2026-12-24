import test from "node:test";
import assert from "node:assert/strict";
import { createCountryComparisonHandler } from "../src/routes/country.routes.js";

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

async function invoke(handler, query = {}) {
  const res = responseRecorder();
  await handler({ query }, res);
  return res;
}

function comparisonDb(overrides = {}) {
  const calls = {};
  const db = {
    country: {
      findMany: async (args) => {
        calls.countries = args;
        return [
          { id: "country-a", name: "Alpha", code: "AA", flag: "A", region: "North", image: null },
          { id: "country-b", name: "Beta", code: "BB", flag: "B", region: "South", image: null },
        ];
      },
    },
    university: {
      groupBy: async (args) => {
        calls.universities = args;
        return [{ countryId: "country-a", _count: { _all: 2 } }];
      },
    },
    course: {
      groupBy: async (args) => {
        calls.courses = args;
        return [
          { countryId: "country-a", _count: { _all: 1 } },
          { countryId: "country-b", _count: { _all: 3 } },
        ];
      },
    },
    visa: {
      groupBy: async (args) => {
        calls.visas = args;
        return [{ countryId: "country-b", _count: { _all: 1 } }];
      },
    },
    scholarshipCountry: {
      findMany: async (args) => {
        calls.directScholarships = args;
        return [
          { countryId: "country-a", scholarshipId: "scholarship-1" },
          { countryId: "country-a", scholarshipId: "scholarship-2" },
          { countryId: "country-b", scholarshipId: "scholarship-3" },
        ];
      },
    },
    scholarshipUniversity: {
      findMany: async (args) => {
        calls.universityScholarships = args;
        return [
          { scholarshipId: "scholarship-1", university: { countryId: "country-a" } },
          { scholarshipId: "scholarship-1", university: { countryId: "country-b" } },
          { scholarshipId: "scholarship-4", university: { countryId: "country-a" } },
        ];
      },
    },
    scholarship: {
      findMany: async (args) => {
        calls.globalScholarships = args;
        return [{ id: "scholarship-global" }];
      },
    },
    ...overrides,
  };
  return { db, calls };
}

test("comparison returns only active public-safe country fields and actual batched published counts", async () => {
  const { db, calls } = comparisonDb();
  const res = await invoke(createCountryComparisonHandler({ db }));

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.count, 2);
  assert.deepEqual(res.body.countries.map((country) => country.catalogCounts), [
    { universities: 2, courses: 1, scholarships: 4, visaGuides: 0 },
    { universities: 0, courses: 3, scholarships: 3, visaGuides: 1 },
  ]);
  assert.deepEqual(Object.keys(res.body.countries[0]).sort(), [
    "catalogCounts", "code", "flag", "id", "image", "name", "region",
  ]);
  assert.deepEqual(calls.countries.where, { status: "ACTIVE" });
  assert.deepEqual(calls.countries.select, {
    id: true, name: true, code: true, flag: true, region: true, image: true,
  });
  assert.deepEqual(calls.universities.where, {
    countryId: { in: ["country-a", "country-b"] }, status: "PUBLISHED",
  });
  assert.deepEqual(calls.courses.where, calls.universities.where);
  assert.deepEqual(calls.visas.where, calls.universities.where);
  assert.equal(calls.directScholarships.where.scholarship.status, "PUBLISHED");
  assert.equal(calls.directScholarships.where.country.status, "ACTIVE");
  assert.equal(calls.universityScholarships.where.scholarship.status, "PUBLISHED");
  assert.deepEqual(calls.universityScholarships.where.university, {
    countryId: { in: ["country-a", "country-b"] },
    status: "PUBLISHED",
    country: { status: "ACTIVE" },
  });
  assert.deepEqual(calls.globalScholarships.where, { status: "PUBLISHED", isGlobal: true });
});

test("scholarships linked directly and through multiple universities count once per country", async () => {
  const { db } = comparisonDb();
  const res = await invoke(createCountryComparisonHandler({ db }));
  const [alpha, beta] = res.body.countries;

  assert.equal(alpha.catalogCounts.scholarships, 4);
  assert.equal(beta.catalogCounts.scholarships, 3);
});

test("true zero counts remain zero rather than falling back to stored country counters", async () => {
  const { db } = comparisonDb({
    university: { groupBy: async () => [] },
    course: { groupBy: async () => [] },
    visa: { groupBy: async () => [] },
    scholarshipCountry: { findMany: async () => [] },
    scholarshipUniversity: { findMany: async () => [] },
    scholarship: { findMany: async () => [] },
  });
  const res = await invoke(createCountryComparisonHandler({ db }));

  assert.deepEqual(res.body.countries.map((country) => country.catalogCounts), [
    { universities: 0, courses: 0, scholarships: 0, visaGuides: 0 },
    { universities: 0, courses: 0, scholarships: 0, visaGuides: 0 },
  ]);
});

test("an unavailable catalog count fails the whole response instead of appearing as zero", async (t) => {
  const originalError = console.error;
  t.after(() => { console.error = originalError; });
  console.error = () => {};
  const { db } = comparisonDb({
    course: { groupBy: async () => { throw new Error("synthetic query failure"); } },
  });
  const res = await invoke(createCountryComparisonHandler({ db }));

  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, {
    success: false,
    message: "Failed to load comparison countries.",
  });
});

test("unsupported selection parameters are rejected before any database query", async () => {
  let queried = false;
  const handler = createCountryComparisonHandler({
    db: { country: { findMany: async () => { queried = true; return []; } } },
  });
  const res = await invoke(handler, { countryIds: "country-a,country-b" });

  assert.equal(res.statusCode, 400);
  assert.equal(queried, false);
});

test("no active countries returns an empty list without catalog queries", async () => {
  let catalogQueries = 0;
  const { db } = comparisonDb({
    country: { findMany: async () => [] },
    university: { groupBy: async () => { catalogQueries += 1; return []; } },
    course: { groupBy: async () => { catalogQueries += 1; return []; } },
    visa: { groupBy: async () => { catalogQueries += 1; return []; } },
    scholarshipCountry: { findMany: async () => { catalogQueries += 1; return []; } },
    scholarshipUniversity: { findMany: async () => { catalogQueries += 1; return []; } },
    scholarship: { findMany: async () => { catalogQueries += 1; return []; } },
  });
  const res = await invoke(createCountryComparisonHandler({ db }));

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { success: true, count: 0, countries: [] });
  assert.equal(catalogQueries, 0);
});
