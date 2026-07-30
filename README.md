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
| 100% "a human receives it" | certainty | ❌ → send a confirmation email |

## Why can't it just verify any Gmail?

Gmail, Outlook and Yahoo — and any domain running on Google Workspace or Microsoft 365 — accept-all at SMTP to stop address enumeration. They answer `RCPT TO` positively for mailboxes that don't exist, so no tool can confirm a specific mailbox there silently. Even Hunter returns an arbitrary score of 50 for webmail addresses. The only method that is 100% is sending a confirmation link the recipient has to click (double opt-in).

## Quick start

```bash
npm install
npm run dev              # watch mode (tsx)
npm test                 # unit + integration tests
# or
npm run build && npm start
```

Server listens on `PORT` (default `3001`). Copy `.env.example` to `.env` for the
available settings.

The tests make live DNS queries against real domains, so they fail offline.

## Use as a library

`validateEmail` is the whole default check — no server, no config:

```ts
import { validateEmail } from "email-verifier"; // or "./src/validate" in-repo

const result = await validateEmail("someone@example.com"); // EmailValidation
```

The deep mailbox probe lives behind `getProvider(name)` in `src/providers`, which
returns a `{ name, available(), verify(email) }` object, or `null` for an unknown
name.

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

The ZeroBounce v2 API takes its key as a URL query parameter — their docs offer
no header auth — so `ZEROBOUNCE_API_KEY` ends up in the full request URL, and
therefore in any egress proxy, reverse proxy or network log that records URLs.

Batch: send `{ "emails": ["a@x.com", "b@y.com"] }` (max 50) instead of `email`.
Addresses must be strings of at most 320 characters.

If `API_KEY` is set, send `Authorization: Bearer $API_KEY` on every request
(except `/health`).

The default response includes: `email` (the input as sent), `normalized`
(trimmed, domain lowercased and punycoded), `valid` (overall verdict), `score`
(0–1 composite confidence), `reason`, and the individual checks — `syntax`,
`lengthOk`, `gibberish`, `plusTag`, `didYouMean`, `mx`, `aFallback`, `provider`,
`verifiable`, `webmail`, `disposable`, `role`, `spf`, `dmarc`, `dnsbl`. When
`deep` is set it also includes a `verification` object
`{ provider, deliverable: "yes" | "no" | "unknown" | "catch_all", detail, raw? }`
from the chosen prober (`smtp` by default, or `provider` from the request body).
`raw` is the provider's untouched response, present only when the provider
returns one (ZeroBounce does; the SMTP prober does not).

Batch requests return `{ "results": [...] }` with one object per input email, in
order.

### `GET /health`

```bash
curl http://localhost:3001/health
```

## Persistence

There is none. The service is stateless: every request runs the checks fresh and
nothing — inputs, results, logs of either — is written anywhere. There is no
database, cache or queue in this repo.

Attach your own: the `/verify` handler in `src/index.ts` is the single place a
result exists before it is serialised, so write it there. Same for a cache read
in front of the checks. Your schema, your database, your retention policy.

## Server install (`setup.sh`)

`setup.sh` provisions a fresh Ubuntu VPS. It runs `sudo` and changes the machine.
Read it before you pipe it into a shell. Exactly what it does:

- Adds the NodeSource apt repository and installs Node.js 22 and `git`.
- Creates `/opt/email-verifier`, chowns it to the invoking user, and clones (or
  `git pull`s) this repo into it.
- Runs `npm install` and `npm run build` there.
- Writes `/etc/systemd/system/email-verifier.service`, running the app as the
  invoking user with `PORT`, `API_KEY` and `EHLO_DOMAIN` baked into the unit,
  then `daemon-reload`s, enables and starts it.
- Generates a random `API_KEY` if you didn't supply one and prints it to stdout,
  along with your public IP (fetched from `ifconfig.me`).

Nothing else is installed and nothing outside those paths is modified. To undo:
`sudo systemctl disable --now email-verifier`, delete the unit file and
`/opt/email-verifier`.

## Configuration

Set via environment variables:

| Variable            | Description                                                          |
| ------------------- | ------------------------------------------------------------------- |
| `PORT`              | HTTP port to listen on (default `3001`).                            |
| `API_KEY`           | If set, requests must send `Authorization: Bearer $API_KEY`.        |
| `EHLO_DOMAIN`       | Domain used in the SMTP `EHLO` / `MAIL FROM` during deep checks.    |
| `DNS_TIMEOUT_MS`    | Per-query DNS timeout, in milliseconds (default `5000`). Queries retry once (`tries: 2`), so worst case is roughly double this. |
| `SMTP_TIMEOUT_MS`   | Per-connection SMTP socket timeout, in milliseconds (default `10000`). |
| `ZEROBOUNCE_API_KEY`| Enables the ZeroBounce deep provider for mailbox verification.      |

## License

MIT
