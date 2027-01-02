import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import app from "../src/app.js";
import reviewRoutes, { REVIEW_UNAVAILABLE_RESPONSE } from "../src/routes/review.routes.js";

async function listen(t, targetApp) {
  const server = targetApp.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

test("mounted public review retrieval and submission return the same unavailable response", async (t) => {
  const baseUrl = await listen(t, app);
  const endpoint = `${baseUrl}/api/reviews/agencies/agency-test`;
  const getResponse = await fetch(endpoint);
  const getBody = await getResponse.json();
  assert.equal(getResponse.status, 503);
  assert.deepEqual(getBody, REVIEW_UNAVAILABLE_RESPONSE);
  assert.equal(Object.hasOwn(getBody, "reviews"), false);
  assert.equal(Object.hasOwn(getBody, "averageRating"), false);
  assert.equal(Object.hasOwn(getBody, "reviewCount"), false);

  const postResponse = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rating: 5, comment: "This review must not be stored." }),
  });
  const postBody = await postResponse.json();
  assert.equal(postResponse.status, 503);
  assert.deepEqual(postBody, REVIEW_UNAVAILABLE_RESPONSE);
});

test("disabled review routes reject submissions and expose no alternate mutation route", async (t) => {
  const isolatedApp = express();
  isolatedApp.use(express.json());
  isolatedApp.use("/reviews", reviewRoutes);
  isolatedApp.use((_req, res) => res.status(404).json({ success: false }));
  const baseUrl = await listen(t, isolatedApp);
  const endpoint = `${baseUrl}/reviews/agencies/agency-test`;

  const postResponse = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rating: 4, comment: "A valid-looking review payload." }),
  });
  assert.equal(postResponse.status, 503);

  for (const method of ["PUT", "PATCH", "DELETE"]) {
    const response = await fetch(endpoint, { method });
    assert.equal(response.status, 404, method);
  }
});
