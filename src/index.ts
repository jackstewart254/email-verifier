import express from "express";
import { validateEmail, isEmailInput, MAX_EMAIL_LENGTH, EmailValidation } from "./validate";
import { getProvider, listProviders, VerifierResult } from "./providers";

const app = express();

const PORT = parseInt(process.env.PORT || "3001", 10);
const API_KEY = process.env.API_KEY || "";
const MAX_BATCH = 50;
const DELAY_BETWEEN_CHECKS_MS = 500; // SMTP deep-batch only — DNS-only path needs none
const DEFAULT_PROVIDER = "smtp";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type DeepResult = EmailValidation & { verification: VerifierResult };

// Auth runs before the body parser: an unauthenticated caller must never reach
// express.json(), whose parse errors would otherwise render Express's default HTML
// page and leak absolute paths and dependency versions.
app.use((req, res, next) => {
  if (!API_KEY) return next();
  if (req.path === "/health") return next();

  const auth = req.headers.authorization;
  if (auth !== `Bearer ${API_KEY}`) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  next();
});

app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// Deep check = full validation + a mailbox-existence probe via the chosen provider.
// The probe must never 500 the request, so a throw/timeout degrades to an unknown result.
async function deepVerify(email: string, providerName: string): Promise<DeepResult> {
  const validation = await validateEmail(email);
  const provider = getProvider(providerName);
  if (!provider) {
    return { ...validation, verification: { provider: providerName, deliverable: "unknown", detail: "unknown provider" } };
  }
  try {
    return { ...validation, verification: await provider.verify(email) };
  } catch {
    return { ...validation, verification: { provider: providerName, deliverable: "unknown", detail: "verification error" } };
  }
}

app.post("/verify", async (req, res) => {
  const { email, emails, deep, provider } = req.body as {
    email?: unknown; emails?: unknown; deep?: boolean; provider?: string;
  };
  const providerName = provider || DEFAULT_PROVIDER;
  const badInput = `Provide 'email' (string) or 'emails' (string[]), max ${MAX_EMAIL_LENGTH} chars each`;

  if (deep && !getProvider(providerName)) {
    res.status(400).json({
      error: `Unknown provider '${providerName}'. Available: ${listProviders().map((p) => p.name).join(", ")}`,
    });
    return;
  }

  if (email && !emails) {
    if (!isEmailInput(email)) {
      res.status(400).json({ error: badInput });
      return;
    }
    res.json(deep ? await deepVerify(email, providerName) : await validateEmail(email));
    return;
  }

  if (emails && Array.isArray(emails)) {
    if (emails.length > MAX_BATCH) {
      res.status(400).json({ error: `Maximum ${MAX_BATCH} emails per batch` });
      return;
    }
    if (!emails.every(isEmailInput)) {
      res.status(400).json({ error: badInput });
      return;
    }

    // Default path is pure DNS — run it in parallel, no inter-email delay.
    if (!deep) {
      const results = await Promise.all(emails.map((e) => validateEmail(e)));
      res.json({ results });
      return;
    }

    // Deep SMTP path hits mail servers — throttle to avoid tripping rate limits.
    const throttle = providerName === "smtp";
    const results: DeepResult[] = [];
    for (let i = 0; i < emails.length; i++) {
      results.push(await deepVerify(emails[i], providerName));
      if (throttle && i < emails.length - 1) await sleep(DELAY_BETWEEN_CHECKS_MS);
    }
    res.json({ results });
    return;
  }

  res.status(400).json({ error: badInput });
});

// JSON errors only — never Express's default HTML page, which includes the stack.
const errorHandler: express.ErrorRequestHandler = (err, _req, res, _next) => {
  const status = typeof err?.status === "number" ? err.status : 500;
  res.status(status).json({ error: status === 500 ? "Internal error" : "Invalid request body" });
};
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`Email validator running on :${PORT}`);
});
