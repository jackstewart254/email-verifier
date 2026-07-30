import type { VerifierProvider, VerifierResult, Deliverable } from "./index";
import { verifyEmail, type SmtpVerificationResult } from "../smtp-verify";

const statusMap: Record<SmtpVerificationResult["status"], Deliverable> = {
  valid: "yes",
  invalid: "no",
  accept_all: "catch_all",
  error: "unknown",
};

export const smtpProvider: VerifierProvider = {
  name: "smtp",
  available: () => true,
  async verify(email: string): Promise<VerifierResult> {
    const result = await verifyEmail(email);
    return {
      provider: "smtp",
      deliverable: statusMap[result.status],
      detail: result.status,
      raw: result,
    };
  },
};
