import * as dns from "dns";
import { resolver } from "./dns-checks";

// 1-hour in-memory cache, including negative results (empty array).
const cache = new Map<string, { records: dns.MxRecord[]; expires: number }>();
const CACHE_TTL_MS = 60 * 60 * 1000;

export async function resolveMx(domain: string): Promise<dns.MxRecord[]> {
  const cached = cache.get(domain);
  if (cached && cached.expires > Date.now()) return cached.records;

  try {
    const records = await resolver.resolveMx(domain);
    records.sort((a, b) => a.priority - b.priority);
    cache.set(domain, { records, expires: Date.now() + CACHE_TTL_MS });
    return records;
  } catch {
    cache.set(domain, { records: [], expires: Date.now() + CACHE_TTL_MS });
    return [];
  }
}
