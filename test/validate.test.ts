import { test } from "node:test";
import assert from "node:assert/strict";
import { validateEmail } from "../src/validate";

test("no @ is a syntax failure", async () => {
  const r = await validateEmail("not-an-email");
  assert.equal(r.syntax, false);
  assert.equal(r.valid, false);
});

test("disposable domain is flagged", async () => {
  const r = await validateEmail("test@mailinator.com");
  assert.equal(r.disposable, true);
});

test("role local-part is flagged", async () => {
  const r = await validateEmail("info@example.com");
  assert.equal(r.role, true);
});

test("real MX-backed address is valid", async () => {
  const r = await validateEmail("test@gmail.com");
  assert.equal(r.mx, true);
  assert.equal(r.valid, true);
});
