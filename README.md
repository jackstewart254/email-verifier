# email-verifier

An email validator that does syntax + DNS/domain checks (works anywhere, no port 25) plus an optional deep mailbox check. The default checks — format, normalization, MX/A records, provider classification, disposable/role/webmail detection, SPF/DMARC and a composite quality score — are pure DNS and lists, so they run on any network including your laptop, serverless, or a $5 VPS. Turn on `deep` and it additionally probes whether the specific mailbox exists, using either the built-in SMTP prober or a pluggable API provider you bring a key for.

## Capabilities

Legend: ✅ Free (DNS/regex/lists, works anywhere) · 🔌 Needs a port-25 host · 🔑 Needs an API key · ❌ Impossible silently

| Capability | Tells you | Status |
|---|---|---|
| Syntax / format / length | shaped like an email | ✅ |
| Normalization + IDN/punycode | canonical form | ✅ |
| Plus/sub-addressing (`user+tag@`) | tagged alias | ✅ |
| Gibberish detection | machine-generated local-part | ✅ |
| Typo suggestion (`gmial`→`gmail`) | did-you-mean | ✅ |
| MX records / A fallback | domain can receive mail | ✅ |
| Provider classification (Google/M365/Yahoo/self-hosted) | is it even verifiable | ✅ |
| Disposable / webmail / role detection | throwaway / personal / not-a-person | ✅ |
| SPF / DMARC presence | domain's mail posture | ✅ |
| Domain blocklist (DNSBL) | known-bad domain | ✅ |
| Composite quality score | overall confidence | ✅ |
| Catch-all / accept-all detection | domain accepts everything | 🔌 |
| SMTP mailbox probe (self-hosted, non-catch-all) | mailbox exists | 🔌 |
| Gmail / M365 / Yahoo mailbox exists | — | ❌ SMTP · 🔑 API |
| "Real person" signal (HaveIBeenPwned) | address is real & used | 🔑 |
| 100% "a human receives it" | certainty | ❌ → send a confirmation email |

## Why can't it just verify any Gmail?

Gmail, Outlook and Yahoo — and any domain running on Google Workspace or Microsoft 365 — accept-all at SMTP to stop address enumeration. They answer `RCPT TO` positively for mailboxes that don't exist, so no tool can confirm a specific mailbox there silently. Even Hunter returns an arbitrary score of 50 for webmail addresses. The only method that is 100% is sending a confirmation link the recipient has to click (double opt-in).

## Quick start

```bash
npm install
npm run dev              # watch mode (tsx)
# or
npm run build && npm start
```

Server listens on `PORT` (default `3001`).

## API

### `POST /verify`

Send `{ "email": "someone@example.com" }` for the default validation (pure DNS,
works anywhere). Add `"deep": true` to also run a mailbox probe (needs a
port-25 host, or a configured API provider).

```bash
# Default — validation only, works anywhere, no port 25
curl -X POST http://localhost:3001/verify \
  -H 'Content-Type: application/json' \
  -d '{"email":"someone@example.com"}'

# Deep — adds a mailbox probe (built-in SMTP prober; needs a port-25 host)
curl -X POST http://localhost:3001/verify \
  -H 'Content-Type: application/json' \
  -d '{"email":"someone@example.com","deep":true}'

# Deep via a pluggable API provider (works for Gmail/M365; set ZEROBOUNCE_API_KEY)
curl -X POST http://localhost:3001/verify \
  -H 'Content-Type: application/json' \
  -d '{"email":"someone@example.com","deep":true,"provider":"zerobounce"}'
```

Batch: send `{ "emails": ["a@x.com", "b@y.com"] }` (max 50) instead of `email`.

If `API_KEY` is set, send `Authorization: Bearer $API_KEY` on every request
(except `/health`).

The default response includes: `valid` (overall verdict), `score` (0–1
composite confidence), `reason`, and the individual checks — `syntax`,
`lengthOk`, `gibberish`, `plusTag`, `didYouMean`, `mx`, `aFallback`, `provider`,
`verifiable`, `webmail`, `disposable`, `role`, `spf`, `dmarc`, `dnsbl`. When
`deep` is set it also includes a `verification` object
`{ provider, deliverable: "yes" | "no" | "unknown" | "catch_all", detail }` from
the chosen prober (`smtp` by default, or `provider` from the request body).

### `GET /health`

```bash
curl http://localhost:3001/health
```

## Configuration

Set via environment variables:

| Variable            | Description                                                          |
| ------------------- | ------------------------------------------------------------------- |
| `PORT`              | HTTP port to listen on (default `3001`).                            |
| `API_KEY`           | If set, requests must send `Authorization: Bearer $API_KEY`.        |
| `EHLO_DOMAIN`       | Domain used in the SMTP `EHLO` / `MAIL FROM` during deep checks.    |
| `SMTP_TIMEOUT_MS`   | Per-connection SMTP socket timeout, in milliseconds (default `10000`). |
| `ZEROBOUNCE_API_KEY`| Enables the ZeroBounce deep provider for mailbox verification.      |

## License

MIT
