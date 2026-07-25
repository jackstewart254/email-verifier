import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSmtpReply } from "../src/smtp-verify";

test("multiline reply completes on the final '250 ' line", () => {
  assert.deepEqual(parseSmtpReply("250-a\r\n250-b\r\n250 c\r\n"), {
    complete: true,
    code: 250,
    message: "c",
  });
});

test("continuation-only buffer is incomplete", () => {
  assert.equal(parseSmtpReply("250-a\r\n250-b\r\n").complete, false);
});

test("single-line greeting completes", () => {
  const r = parseSmtpReply("220 hi\r\n");
  assert.equal(r.complete, true);
  assert.equal(r.code, 220);
});

test("partial final line without CRLF is incomplete", () => {
  assert.equal(parseSmtpReply("250 o").complete, false);
});
