import { test } from "node:test";
import assert from "node:assert/strict";
import { validateEmail, isEmailInput, MAX_EMAIL_LENGTH } from "../src/validate";

test("isEmailInput rejects non-strings and over-long input", () => {
  assert.equal(isEmailInput("test@example.com"), true);
  assert.equal(isEmailInput("a".repeat(MAX_EMAIL_LENGTH)), true);
  assert.equal(isEmailInput("a".repeat(MAX_EMAIL_LENGTH + 1)), false);
  assert.equal(isEmailInput(123), false);
  assert.equal(isEmailInput(null), false);
  assert.equal(isEmailInput(undefined), false);
  assert.equal(isEmailInput({ email: "test@example.com" }), false);
  assert.equal(isEmailInput(["test@example.com"]), false);
});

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
