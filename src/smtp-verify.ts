import * as dns from "dns";
import * as net from "net";
import * as crypto from "crypto";
import * as os from "os";

export interface SmtpVerificationResult {
  email: string;
  status: "valid" | "invalid" | "accept_all" | "error";
  quality_score: number | null;
}

const EHLO_DOMAIN = process.env.EHLO_DOMAIN || os.hostname();
const SMTP_TIMEOUT_MS = parseInt(process.env.SMTP_TIMEOUT_MS || "10000", 10);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Caches (1hr TTL)
const mxCache = new Map<string, { records: dns.MxRecord[]; expires: number }>();
const catchAllCache = new Map<string, { isCatchAll: boolean; expires: number }>();
const CACHE_TTL_MS = 60 * 60 * 1000;

async function resolveMx(domain: string): Promise<dns.MxRecord[]> {
  const cached = mxCache.get(domain);
  if (cached && cached.expires > Date.now()) return cached.records;

  try {
    const records = await dns.promises.resolveMx(domain);
    records.sort((a, b) => a.priority - b.priority);
    mxCache.set(domain, { records, expires: Date.now() + CACHE_TTL_MS });
    return records;
  } catch {
    mxCache.set(domain, { records: [], expires: Date.now() + CACHE_TTL_MS });
    return [];
  }
}

// Parse an SMTP reply buffer. A reply is only COMPLETE once a properly
// terminated line matches `^\d{3} ` (three digits + SPACE = final line);
// `\d{3}-` lines are continuations and a trailing line without CRLF is partial.
export function parseSmtpReply(buffer: string): { complete: boolean; code: number; message: string } {
  // Drop the trailing element: it is the not-yet-terminated partial line
  // (or "" when the buffer ends in \r\n) — only fully received lines count.
  const lines = buffer.split("\r\n").slice(0, -1);
  for (const line of lines) {
    if (/^\d{3} /.test(line)) {
      return { complete: true, code: parseInt(line.slice(0, 3), 10), message: line.slice(4) };
    }
  }
  return { complete: false, code: 0, message: "" };
}

function smtpProbe(mxHost: string, recipientEmail: string): Promise<{ code: number; message: string }> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let step = 0;
    let resolved = false;

    const done = (code: number, message = "") => {
      if (resolved) return;
      resolved = true;
      socket.destroy();
      resolve({ code, message });
    };

    socket.setTimeout(SMTP_TIMEOUT_MS);
    socket.on("timeout", () => done(-1, "timeout"));
    socket.on("error", (err) => done(-1, err.message));

    let buffer = "";

    socket.on("data", (data) => {
      buffer += data.toString();

      // Only advance the state machine on a COMPLETE reply — multiline
      // greetings/EHLO (Gmail/Outlook) and TCP-split packets stay buffered.
      const { complete, code, message: msg } = parseSmtpReply(buffer);
      if (!complete) return;
      buffer = "";

      switch (step) {
        case 0: // Server greeting
          if (code >= 200 && code < 300) {
            step = 1;
            socket.write(`EHLO ${EHLO_DOMAIN}\r\n`);
          } else {
            done(code, msg);
          }
          break;
        case 1: // EHLO response
          if (code >= 200 && code < 300) {
            step = 2;
            socket.write(`MAIL FROM:<verify@${EHLO_DOMAIN}>\r\n`);
          } else {
            done(code, msg);
          }
          break;
        case 2: // MAIL FROM response
          if (code >= 200 && code < 300) {
            step = 3;
            socket.write(`RCPT TO:<${recipientEmail}>\r\n`);
          } else {
            done(code, msg);
          }
          break;
        case 3: // RCPT TO response
          socket.write("QUIT\r\n");
          done(code, msg);
          break;
      }
    });

    socket.connect(25, mxHost);
  });
}

async function isCatchAll(domain: string, mxHost: string): Promise<boolean> {
  const cached = catchAllCache.get(domain);
  if (cached && cached.expires > Date.now()) return cached.isCatchAll;

  const random = crypto.randomBytes(8).toString("hex");
  const probeEmail = `test-${random}@${domain}`;
  const { code } = await smtpProbe(mxHost, probeEmail);
  const result = code >= 200 && code < 300;

  catchAllCache.set(domain, { isCatchAll: result, expires: Date.now() + CACHE_TTL_MS });
  return result;
}

export async function verifyEmail(email: string): Promise<SmtpVerificationResult> {
  const domain = email.split("@")[1];
  if (!domain) {
    return { email, status: "invalid", quality_score: 0 };
  }

  const mxRecords = await resolveMx(domain);
  if (mxRecords.length === 0) {
    return { email, status: "invalid", quality_score: 0 };
  }

  const mxHost = mxRecords[0].exchange;

  // Catch-all detection
  try {
    const catchAll = await isCatchAll(domain, mxHost);
    if (catchAll) {
      return { email, status: "accept_all", quality_score: 0.5 };
    }
  } catch {
    // Continue with direct probe
  }

  // Direct SMTP probe
  try {
    let { code, message } = await smtpProbe(mxHost, email);

    // Greylisting: a first-time sender often gets a transient 4xx. Wait and retry once.
    if (code >= 400 && code < 500) {
      await sleep(2000);
      ({ code, message } = await smtpProbe(mxHost, email));
    }

    if (code >= 200 && code < 300) {
      return { email, status: "valid", quality_score: 1 };
    } else if (code >= 500 && code < 600) {
      return { email, status: "invalid", quality_score: 0 };
    } else if (code === -1 && message === "timeout") {
      return { email, status: "error", quality_score: null };
    } else {
      // Still 4xx (or other) — permanent-rejection language means invalid, else error
      const msg = message.toLowerCase();
      if (msg.includes("permanent") || msg.includes("invalid address") || msg.includes("does not exist") || msg.includes("no such user")) {
        return { email, status: "invalid", quality_score: 0 };
      }
      return { email, status: "error", quality_score: null };
    }
  } catch {
    return { email, status: "error", quality_score: null };
  }
}
