import * as dns from "dns";
import { PROVIDER_PATTERNS } from "./data/providers";

// Bounded per-query DNS timeout: the system default (~30s) lets one hanging
// lookup stall a whole batch. tries=2 so a single dropped UDP packet doesn't
// read as "no records" — worst case ~2x the timeout.
const DNS_TIMEOUT_MS = parseInt(process.env.DNS_TIMEOUT_MS || "5000", 10);
export const resolver = new dns.promises.Resolver({ timeout: DNS_TIMEOUT_MS, tries: 2 });

export type MailProvider =
  | "google" | "microsoft365" | "microsoft-consumer"
  | "yahoo" | "apple" | "proton" | "zoho" | "fastmail"
  | "other" | "none";

// Pure: classify from MX exchange hostnames alone.
export function classifyProvider(mx: dns.MxRecord[]): MailProvider {
  if (mx.length === 0) return "none";
  const hosts = mx.map((r) => r.exchange.toLowerCase());
  for (const { match, provider } of PROVIDER_PATTERNS) {
    if (hosts.some((h) => h.includes(match))) return provider;
  }
  return "other";
}

export async function hasSpf(domain: string): Promise<boolean> {
  try {
    const records = await resolver.resolveTxt(domain);
    return records.some((chunks) => chunks.join("").toLowerCase().startsWith("v=spf1"));
  } catch {
    return false;
  }
}

export async function getDmarcPolicy(domain: string): Promise<string | null> {
  try {
    const records = await resolver.resolveTxt(`_dmarc.${domain}`);
    const dmarc = records
      .map((chunks) => chunks.join(""))
      .find((txt) => txt.toLowerCase().startsWith("v=dmarc1"));
    if (!dmarc) return null;
    // Anchor to start-or-`;` so `sp=`/`pct=` can't be mistaken for the `p=` tag.
    const match = dmarc.match(/(?:^|;)\s*p\s*=\s*(none|quarantine|reject)\b/i);
    return match ? match[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

export async function isOnDnsbl(domain: string): Promise<boolean> {
  // ponytail: uses Spamhaus public DBL mirror; has query limits — point at a dedicated feed for high volume
  try {
    const addresses = await resolver.resolve4(`${domain}.dbl.spamhaus.org`);
    // 127.0.1.x = genuine listing; 127.255.255.x = blocked/rate-limited, not a hit.
    return addresses.some((ip) => ip.startsWith("127.0.1."));
  } catch {
    return false;
  }
}

async function resolves(query: Promise<string[]>): Promise<boolean> {
  try {
    return (await query).length > 0;
  } catch {
    return false;
  }
}

export async function hasARecord(domain: string): Promise<boolean> {
  return (await resolves(resolver.resolve4(domain))) || (await resolves(resolver.resolve6(domain)));
}
