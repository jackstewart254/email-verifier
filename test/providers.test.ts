import { test } from "node:test";
import assert from "node:assert/strict";
import { getProvider } from "../src/providers/index";
import { zerobounceProvider, mapZeroBounceStatus } from "../src/providers/zerobounce";

test("getProvider('smtp') returns the smtp provider", () => {
  const p = getProvider("smtp");
  assert.ok(p);
  assert.equal(p.name, "smtp");
});

test("getProvider('nope') is null", () => {
  assert.equal(getProvider("nope"), null);
});

test("zerobounce is unavailable without an API key", () => {
  delete process.env.ZEROBOUNCE_API_KEY;
  assert.equal(zerobounceProvider.available(), false);
});

test("mapZeroBounceStatus maps statuses to deliverables", () => {
  assert.equal(mapZeroBounceStatus("valid"), "yes");
  assert.equal(mapZeroBounceStatus("invalid"), "no");
  assert.equal(mapZeroBounceStatus("catch-all"), "catch_all");
  assert.equal(mapZeroBounceStatus("spamtrap"), "unknown");
});
