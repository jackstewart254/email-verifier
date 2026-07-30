import type { MailProvider } from "../dns-checks";

// ponytail: substring match on lowercased MX exchange hostnames; first match wins,
// so order matters — olc.protection.outlook.com (consumer) must precede the generic
// *.protection.outlook.com (M365) patterns it would otherwise be swallowed by.
export const PROVIDER_PATTERNS: ReadonlyArray<{ match: string; provider: MailProvider }> = [
  { match: "google.com", provider: "google" },
  { match: "googlemail.com", provider: "google" },
  { match: "olc.protection.outlook.com", provider: "microsoft-consumer" },
  { match: "mail.protection.outlook.com", provider: "microsoft365" },
  { match: "protection.outlook.com", provider: "microsoft365" },
  { match: "yahoodns.net", provider: "yahoo" },
  { match: ".yahoo.com", provider: "yahoo" },
  { match: "icloud.com", provider: "apple" },
  { match: "apple.com", provider: "apple" },
  { match: "mail.me.com", provider: "apple" },
  { match: "protonmail.ch", provider: "proton" },
  { match: "proton.me", provider: "proton" },
  { match: "zoho.com", provider: "zoho" },
  { match: "zohomail", provider: "zoho" },
  { match: "messagingengine.com", provider: "fastmail" },
];
