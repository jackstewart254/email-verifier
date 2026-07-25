import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyProvider, hasSpf, getDmarcPolicy, isOnDnsbl, hasARecord } from "../src/dns-checks";

test("classifyProvider maps MX exchange hostnames to providers", () => {
  assert.equal(classifyProvider([{ priority: 1, exchange: "aspmx.l.google.com" }]), "google");
  assert.equal(classifyProvider([{ priority: 1, exchange: "x.mail.protection.outlook.com" }]), "microsoft365");
  assert.equal(classifyProvider([{ priority: 1, exchange: "x.olc.protection.outlook.com" }]), "microsoft-consumer");
  assert.equal(classifyProvider([{ priority: 1, exchange: "mta5.am0.yahoodns.net" }]), "yahoo");
  assert.equal(classifyProvider([]), "none");
  assert.equal(classifyProvider([{ priority: 1, exchange: "mail.acme-self-hosted.com" }]), "other");
});

test("hasSpf finds an SPF record on google.com", async () => {
  assert.equal(await hasSpf("google.com"), true);
});

test("getDmarcPolicy returns a policy for google.com", async () => {
  assert.notEqual(await getDmarcPolicy("google.com"), null);
});

test("hasARecord resolves google.com", async () => {
  assert.equal(await hasARecord("google.com"), true);
});

test("isOnDnsbl is false for a clean domain", async () => {
  assert.equal(await isOnDnsbl("google.com"), false);
});
