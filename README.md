# email-verifier

An email validator that does syntax and DNS/domain checks, plus an optional deep mailbox check. The default checks are format, normalization, MX/A records, provider classification, disposable/role/webmail detection, SPF/DMARC and a composite quality score. All of it is pure DNS and lists, so it runs on any network, including your laptop, serverless, or a $5 VPS, and it never needs port 25. Turn on `deep` and it additionally probes whether a specific mailbox exists, using either the built in SMTP prober or a pluggable API provider you bring a key for.

## Why this exists

I built this because I wanted a way to advertise my software development work to local businesses around me, and to do that I needed real emails I could send to. The plan, back in January and February, was a pipeline: scrape businesses from Google's API, follow each business to its website, pull the domain and any names or addresses off that site, generate the likely address variations for the people I found, then run every variation through this verifier and keep the ones that came back real. It worked. I validated real addresses for real people. What I ran into was that the pipeline is a full time job on its own. The verifier is only one piece of it, and to get anything out of it you have to keep the scrapers running, keep the sources fresh, and keep the whole thing maintained, and I did not want to maintain it. So I am open sourcing the engine, the email verifying client I was running addresses against, and leaving the business around it to whoever wants to build it.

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
| Gmail / M365 / Yahoo mailbox exists | no reliable answer | ❌ SMTP · 🔑 API |
| 100% "a human receives it" | certainty | ❌ → send a confirmation email |

## How it works

One call to `validateEmail` runs the following, in order, and stops as early as it can.

1. **Normalize.** Trim, split on `@`, lowercase the domain and convert it to punycode, so `USER@Bücher.de` and `user@xn--bcher-kva.de` are treated as the same address.
2. **Local checks, no network.** Length against the RFC limits, plus tag extraction from `user+tag@`, a gibberish heuristic on the local part, and a typo suggestion against a list of commonly mistyped domains. Then the syntax regex. **If the syntax fails, it returns here and never touches the network**, so garbage input costs nothing.
3. **One MX lookup.** The MX hostnames are then used twice: to decide whether the domain can receive mail at all, and to classify who actually hosts it (Google, Microsoft 365, Microsoft consumer, Yahoo, Apple, Proton, or self hosted).
4. **Four DNS checks in parallel.** SPF presence, DMARC policy, a domain blocklist lookup, and an A/AAAA fallback. The A lookup only fires when there is no MX record, since a domain with an A record and no MX still accepts mail under the implicit MX rule.
5. **List lookups in memory.** Disposable domain, role account local part such as `info` or `sales`, and consumer webmail. These are bundled data files, not network calls.
6. **Score.** A deliverable address starts at 0.5. SPF adds 0.1, a DMARC policy adds 0.1, a recognised host adds 0.05. A disposable domain or a blocklist hit subtracts 0.4, a gibberish local part subtracts 0.2, a role account subtracts 0.1. The result is clamped to the range 0 to 1. An undeliverable address scores 0 outright. Alongside the number you get a `reason` naming the single most salient finding, so you can filter on the number or read the verdict.
7. **Optional deep probe.** Only when you ask for it. See the API section below.

The scoring weights are a transparent, deliberately boring heuristic. They are eight lines in `src/validate.ts` and you should tune them against your own bounce data rather than trusting mine.

### What makes it robust

- **Bounded DNS.** Every lookup goes through one shared resolver with an explicit timeout, so a hanging nameserver cannot stall a request or a batch. It retries once, because a single dropped UDP packet otherwise reads as "no MX" and throws away a perfectly good address.
- **Guarded at the trust boundary.** Request bodies are untrusted JSON. Anything that is not a string, or is longer than the 320 character RFC limit, is rejected with a 400 before it reaches the validator. Authentication runs before body parsing, so a malformed body from an unauthenticated caller gets a 401 and never reaches the parser, and errors return plain JSON with no stack traces or filesystem paths.
- **Fails cheap.** Bad syntax returns before any network call. Batches are capped at 50.
- **Stateless.** No database, no cache, no queue, no shared state of any kind, so you can run as many copies behind a load balancer as you like.
- **Small.** One runtime dependency, Express. Everything else is Node's standard library. 25 tests.

## Why can't it just verify any Gmail?

Gmail, Outlook and Yahoo accept everything at SMTP, and so does any domain running on Google Workspace or Microsoft 365. They do it to stop address enumeration. They answer `RCPT TO` positively for mailboxes that do not exist, so no tool can confirm a specific mailbox there silently. Even Hunter returns an arbitrary score of 50 for webmail addresses. The only method that is 100% is sending a confirmation link the recipient has to click, otherwise known as double opt in.

This is why the `verifiable` field exists in the response. It tells you honestly whether a mailbox probe could ever have worked for that address, instead of selling you a number that means nothing.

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

`validateEmail` is the whole default check. No server, no config.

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
works anywhere). Add `"deep": true` to also run a mailbox probe, which needs a
port-25 host or a configured API provider.

```bash
# Default: validation only, works anywhere, no port 25
curl -X POST http://localhost:3001/verify \
  -H 'Content-Type: application/json' \
  -d '{"email":"someone@example.com"}'

# Deep: adds a mailbox probe (built-in SMTP prober; needs a port-25 host)
curl -X POST http://localhost:3001/verify \
  -H 'Content-Type: application/json' \
  -d '{"email":"someone@example.com","deep":true}'

# Deep via a pluggable API provider (works for Gmail/M365; set ZEROBOUNCE_API_KEY)
curl -X POST http://localhost:3001/verify \
  -H 'Content-Type: application/json' \
  -d '{"email":"someone@example.com","deep":true,"provider":"zerobounce"}'
```

The ZeroBounce v2 API takes its key as a URL query parameter, and their docs
offer no header auth, so `ZEROBOUNCE_API_KEY` ends up in the full request URL and
therefore in any egress proxy, reverse proxy or network log that records URLs.

Batch: send `{ "emails": ["a@x.com", "b@y.com"] }` (max 50) instead of `email`.
Addresses must be strings of at most 320 characters.

If `API_KEY` is set, send `Authorization: Bearer $API_KEY` on every request
(except `/health`).

The default response includes `email` (the input as sent), `normalized`
(trimmed, domain lowercased and punycoded), `valid` (overall verdict), `score`
(composite confidence from 0 to 1), `reason`, and the individual checks:
`syntax`, `lengthOk`, `gibberish`, `plusTag`, `didYouMean`, `mx`, `aFallback`,
`provider`, `verifiable`, `webmail`, `disposable`, `role`, `spf`, `dmarc` and
`dnsbl`. When `deep` is set it also includes a `verification` object
`{ provider, deliverable: "yes" | "no" | "unknown" | "catch_all", detail, raw? }`
from the chosen prober (`smtp` by default, or `provider` from the request body).
`raw` is the provider's untouched response, present only when the provider
returns one. ZeroBounce does, the SMTP prober does not.

Batch requests return `{ "results": [...] }` with one object per input email, in
order.

### `GET /health`

```bash
curl http://localhost:3001/health
```

## You need to attach a database

There is no persistence here and that is deliberate. The service is stateless.
Every request runs the checks fresh, and nothing is written anywhere: not the
addresses you sent, not the results, not a log of either. There is no database,
cache or queue in this repo, and there is no scraper either.

That is the part you build, and it is where all the value is. The `/verify`
handler in `src/index.ts` is the single place a result exists before it is
serialised, so that is where your writes go. A cache read belongs directly in
front of the checks. Your schema, your database, your retention policy.

Once you have storage, the obvious things become possible:

- Keep every address you have ever checked, with its score, its reason and the
  timestamp, so you never pay to check the same address twice.
- Keep the hits separately. The addresses that came back real are the asset, and
  they compound.
- Re-check on a schedule. Domains change hosts, people leave companies, and a
  result from six months ago is a guess.
- Put a queue in front of it and feed it from a scraper, which is the pipeline I
  described at the top.
- Track which guessed variations actually landed, per provider and per domain
  shape, and use that to rank your guesses better next time.

That is a micro business. The engine is the boring, solved part, and it is done
and it is here. The surrounding infrastructure, the storage, the scheduling, the
scraping and the interface someone actually pays for, is the part worth owning.
Take it and build it.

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
