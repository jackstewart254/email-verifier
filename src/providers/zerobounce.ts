import type { VerifierProvider, VerifierResult, Deliverable } from "./index";

// valid -> yes, invalid -> no, catch-all -> catch_all; everything else
// (unknown / spamtrap / abuse / do_not_mail / error) -> unknown.
export function mapZeroBounceStatus(s: string): Deliverable {
  switch (s) {
    case "valid":
      return "yes";
    case "invalid":
      return "no";
    case "catch-all":
      return "catch_all";
    default:
      return "unknown";
  }
}

interface ZeroBounceResponse {
  status?: string;
  sub_status?: string;
}

export const zerobounceProvider: VerifierProvider = {
  name: "zerobounce",
  available: () => !!process.env.ZEROBOUNCE_API_KEY,
  async verify(email: string): Promise<VerifierResult> {
    const key = process.env.ZEROBOUNCE_API_KEY;
    if (!key) {
      return { provider: "zerobounce", deliverable: "unknown", detail: "no ZEROBOUNCE_API_KEY set" };
    }

    try {
      const res = await fetch(
        `https://api.zerobounce.net/v2/validate?api_key=${key}&email=${encodeURIComponent(email)}`
      );
      const data = (await res.json()) as ZeroBounceResponse;
      const status = data.status ?? "unknown";
      const detail = data.sub_status ? `${status}/${data.sub_status}` : status;
      return {
        provider: "zerobounce",
        deliverable: mapZeroBounceStatus(status),
        detail,
        raw: data,
      };
    } catch (err) {
      return {
        provider: "zerobounce",
        deliverable: "unknown",
        detail: err instanceof Error ? err.message : "network error",
      };
    }
  },
};
