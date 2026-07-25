import express from "express";
import { validateEmail, EmailValidation } from "./validate";
import { getProvider, listProviders, VerifierResult } from "./providers";

const app = express();
app.use(express.json());

const PORT = parseInt(process.env.PORT || "3001", 10);
const API_KEY = process.env.API_KEY || "";
const MAX_BATCH = 50;
const DELAY_BETWEEN_CHECKS_MS = 500; // SMTP deep-batch only — DNS-only path needs none
const DEFAULT_PROVIDER = "smtp";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type DeepResult = EmailValidation & { verification: VerifierResult };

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
    email?: string; emails?: string[]; deep?: boolean; provider?: string;
  };
  const providerName = provider || DEFAULT_PROVIDER;

  if (deep && !getProvider(providerName)) {
    res.status(400).json({
      error: `Unknown provider '${providerName}'. Available: ${listProviders().map((p) => p.name).join(", ")}`,
    });
    return;
  }

  if (email && !emails) {
    res.json(deep ? await deepVerify(email, providerName) : await validateEmail(email));
    return;
  }

  if (emails && Array.isArray(emails)) {
    if (emails.length > MAX_BATCH) {
      res.status(400).json({ error: `Maximum ${MAX_BATCH} emails per batch` });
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

  res.status(400).json({ error: "Provide 'email' (string) or 'emails' (string[])" });
});

app.listen(PORT, () => {
  console.log(`Email validator running on :${PORT}`);
});
