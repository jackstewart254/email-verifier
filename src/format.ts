import { COMMON_DOMAINS } from "./data/common-domains";

// RFC limits: local <=64, domain <=255, full address <=254.
export function checkLength(local: string, domain: string): boolean {
  return (
    local.length <= 64 &&
    domain.length <= 255 &&
    local.length + 1 + domain.length <= 254
  );
}

// Everything after the first '+': "jack+news" -> "news", "jack+" -> "", "jack" -> null.
export function extractPlusTag(local: string): string | null {
  const i = local.indexOf("+");
  return i === -1 ? null : local.slice(i + 1);
}

// ponytail: heuristic thresholds; tune against a real dataset if false-positives matter
export function isGibberish(local: string): boolean {
  const s = local.split("+")[0].toLowerCase();
  if (s.length === 0) return false;

  const letters = s.match(/[a-z]/g)?.length ?? 0;
  const vowels = s.match(/[aeiouy]/g)?.length ?? 0; // y counts as a vowel — spares names like "krzysztof"
  const digits = s.match(/[0-9]/g)?.length ?? 0;
  const vowelRatio = vowels / s.length;
  const digitRatio = digits / s.length;
  // 7+, y excluded — spares concatenated real surnames ("jackmcleanstewart") while still catching randoms
  const longConsonantRun = /[bcdfghjklmnpqrstvwxz]{7,}/.test(s);

  return (
    (s.length >= 12 && vowelRatio < 0.25) ||
    longConsonantRun ||
    (digitRatio > 0.5 && s.length >= 8) ||
    (s.length >= 6 && vowels === 0 && letters >= 4)
  );
}

// Closest common domain within edit distance 1..2, else null (0 = correct, so null).
export function suggestDomainTypo(domain: string): string | null {
  const d = domain.toLowerCase();
  let best: string | null = null;
  let bestDist = Infinity;
  for (const candidate of COMMON_DOMAINS) {
    const dist = levenshtein(d, candidate);
    if (dist === 0) return null;
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return bestDist <= 2 ? best : null;
}

// IDN/unicode -> punycode ASCII via the URL parser; input unchanged on failure.
export function domainToAscii(domain: string): string {
  try {
    return new URL("http://" + domain).hostname;
  } catch {
    return domain;
  }
}

function levenshtein(a: string, b: string): number {
  const n = b.length;
  const row = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = row[0];
    row[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = row[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diag + cost);
      diag = tmp;
    }
  }
  return row[n];
}
