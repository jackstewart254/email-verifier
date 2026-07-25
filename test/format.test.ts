import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkLength,
  extractPlusTag,
  isGibberish,
  suggestDomainTypo,
  domainToAscii,
} from "../src/format";

test("checkLength passes normal, fails over-long local", () => {
  assert.equal(checkLength("jack", "example.com"), true);
  assert.equal(checkLength("a".repeat(64), "example.com"), true);
  assert.equal(checkLength("a".repeat(65), "example.com"), false);
});

test("checkLength fails when the whole address exceeds 254", () => {
  assert.equal(checkLength("a".repeat(64), "b".repeat(250) + ".com"), false);
});

test("extractPlusTag pulls the first tag, else null", () => {
  assert.equal(extractPlusTag("jack+news"), "news");
  assert.equal(extractPlusTag("jack"), null);
  assert.equal(extractPlusTag("jack+"), "");
  assert.equal(extractPlusTag("jack+a+b"), "a+b");
});

test("isGibberish flags randoms, spares real names", () => {
  assert.equal(isGibberish("qkzxwbrtmn"), true);
  assert.equal(isGibberish("8f3k9x2m1p"), true);
  assert.equal(isGibberish("kj3f9xqz"), true);
  assert.equal(isGibberish("john.smith"), false);
  assert.equal(isGibberish("jack.mclean"), false);
  assert.equal(isGibberish("jackmcleanstewart49"), false); // concatenated real surname, no separators
  assert.equal(isGibberish("sales"), false);
  assert.equal(isGibberish("a.b"), false);
});

test("isGibberish strips the +tag before judging", () => {
  assert.equal(isGibberish("john.smith+qkzxwbrtmn"), false);
});

test("suggestDomainTypo catches close misspellings only", () => {
  assert.equal(suggestDomainTypo("gmial.com"), "gmail.com");
  assert.equal(suggestDomainTypo("gmail.com"), null);
  assert.equal(suggestDomainTypo("example.com"), null);
});

test("domainToAscii punycodes IDN, passes ASCII through", () => {
  assert.equal(domainToAscii("bücher.de"), "xn--bcher-kva.de");
  assert.equal(domainToAscii("gmail.com"), "gmail.com");
});
