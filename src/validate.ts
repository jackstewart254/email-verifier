import { resolveMx } from "./mx";
import { DISPOSABLE_DOMAINS } from "./data/disposable";
import { ROLE_LOCALPARTS } from "./data/roles";
import { checkLength, extractPlusTag, isGibberish, suggestDomainTypo, domainToAscii } from "./format";
import { classifyProvider, hasSpf, getDmarcPolicy, isOnDnsbl, hasARecord, MailProvider } from "./dns-checks";

export interface EmailValidation {
  email: string; // original input
  normalized: string; // trimmed; domain lowercased + punycoded
  valid: boolean; // syntax && lengthOk && (mx || aFallback)
  score: number; // 0..1 composite confidence
  reason: string; // most salient finding
  // format
  syntax: boolean;
  lengthOk: boolean;
  gibberish: boolean; // local-part looks machine-generated
  plusTag: string | null; // "tag" from user+tag@, else null
  didYouMean: string | null; // suggested correction, else null
  // domain / dns
  mx: boolean;
  aFallback: boolean; // no MX but domain has an A/AAAA record (implicit MX)
  provider: MailProvider; // who hosts the mailbox (from MX)
  verifiable: boolean; // an SMTP mailbox probe could actually work here
  webmail: boolean; // free consumer webmail domain (personal address)
  disposable: boolean;
  role: boolean;
  spf: boolean;
  dmarc: string | null; // DMARC policy: "none" | "quarantine" | "reject" | null
  dnsbl: boolean; // domain listed on a blocklist
}

// Pragmatic HTML5-style address regex; not full RFC 5322.
const EMAIL_RE =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

// Consumer webmail domains whose provider class is ambiguous (Google hosts both
// gmail.com and business Workspace domains, so "provider" alone can't tell them apart).
const KNOWN_WEBMAIL = new Set([
  "gmail.com", "googlemail.com", "gmx.com", "gmx.net", "mail.com", "yandex.com", "yandex.ru",
]);

function isWebmail(domain: string, provider: MailProvider): boolean {
  // microsoft-consumer / yahoo / apple / proton MX patterns only serve personal webmail,
  // so the provider class is a reliable signal there; Google needs the explicit domain list.
  return (
    KNOWN_WEBMAIL.has(domain) ||
    provider === "microsoft-consumer" ||
    provider === "yahoo" ||
    provider === "apple" ||
    provider === "proton"
  );
}

// ponytail: transparent additive heuristic; tune weights against real bounce data if it matters
function computeScore(v: {
  deliverable: boolean; spf: boolean; dmarc: boolean; knownHost: boolean;
  disposable: boolean; dnsbl: boolean; gibberish: boolean; role: boolean;
}): number {
  if (!v.deliverable) return 0;
  let score = 0.5;
  if (v.spf) score += 0.1;
  if (v.dmarc) score += 0.1;
  if (v.knownHost) score += 0.05;
  if (v.disposable) score -= 0.4;
  if (v.dnsbl) score -= 0.4;
  if (v.gibberish) score -= 0.2;
  if (v.role) score -= 0.1;
  return Math.round(Math.max(0, Math.min(1, score)) * 100) / 100;
}

function empty(email: string, normalized: string, extra: Partial<EmailValidation>): EmailValidation {
  return {
    email, normalized, valid: false, score: 0, reason: "invalid syntax",
    syntax: false, lengthOk: false, gibberish: false, plusTag: null, didYouMean: null,
    mx: false, aFallback: false, provider: "none", verifiable: false, webmail: false,
    disposable: false, role: false, spf: false, dmarc: null, dnsbl: false,
    ...extra,
  };
}

// Trust boundary: request bodies are unvalidated JSON, and a non-string reaching
// .trim() below throws inside an async handler (Express 4 doesn't catch that — the
// process exits). 320 = RFC 5321 max path, anything longer is not an address.
export const MAX_EMAIL_LENGTH = 320;
export function isEmailInput(value: unknown): value is string {
  return typeof value === "string" && value.length <= MAX_EMAIL_LENGTH;
}

export async function validateEmail(email: string): Promise<EmailValidation> {
  const trimmed = email.trim();
  const parts = trimmed.split("@");

  if (parts.length !== 2 || parts[0].length === 0 || parts[1].length === 0) {
    return empty(email, trimmed, {});
  }

  const local = parts[0];
  const domain = domainToAscii(parts[1]).toLowerCase();
  const normalized = `${local}@${domain}`;

  const lengthOk = checkLength(local, domain);
  const plusTag = extractPlusTag(local);
  const gibberish = isGibberish(local);
  const typo = suggestDomainTypo(domain);
  const didYouMean = typo ? `${local}@${typo}` : null;
  const syntax = EMAIL_RE.test(normalized);

  if (!syntax) {
    return empty(email, normalized, { lengthOk, gibberish, plusTag, didYouMean });
  }

  const mxRecords = await resolveMx(domain);
  const mx = mxRecords.length > 0;
  const provider = classifyProvider(mxRecords);

  const [spf, dmarc, dnsbl, aRecord] = await Promise.all([
    hasSpf(domain),
    getDmarcPolicy(domain),
    isOnDnsbl(domain),
    mx ? Promise.resolve(false) : hasARecord(domain),
  ]);

  const aFallback = !mx && aRecord;
  const deliverable = mx || aFallback;
  const baseLocal = local.split("+")[0].toLowerCase();
  const disposable = DISPOSABLE_DOMAINS.has(domain);
  const role = ROLE_LOCALPARTS.has(baseLocal);
  const webmail = isWebmail(domain, provider);
  const verifiable = provider === "other"; // giants/webmail accept-all; only self-hosted/niche is probeable

  const valid = syntax && lengthOk && deliverable;
  const score = computeScore({
    deliverable, spf, dmarc: dmarc !== null, knownHost: provider !== "none" && provider !== "other",
    disposable, dnsbl, gibberish, role,
  });

  const reason = !lengthOk
    ? "address too long"
    : !deliverable
      ? "no MX records for domain"
      : dnsbl
        ? "domain on blocklist"
        : disposable
          ? "disposable domain"
          : gibberish
            ? "gibberish local-part"
            : role
              ? "role account"
              : "valid";

  return {
    email, normalized, valid, score, reason,
    syntax: true, lengthOk, gibberish, plusTag, didYouMean,
    mx, aFallback, provider, verifiable, webmail, disposable, role, spf, dmarc, dnsbl,
  };
}
