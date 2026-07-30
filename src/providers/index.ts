import { smtpProvider } from "./smtp";
import { zerobounceProvider } from "./zerobounce";

export type Deliverable = "yes" | "no" | "unknown" | "catch_all";

export interface VerifierResult {
  provider: string;
  deliverable: Deliverable;
  detail: string;
  raw?: unknown;
}

export interface VerifierProvider {
  name: string;
  available(): boolean; // true if usable (e.g. API key present); smtp is always true
  verify(email: string): Promise<VerifierResult>;
}

const registry: VerifierProvider[] = [smtpProvider, zerobounceProvider];

export function getProvider(name: string): VerifierProvider | null {
  return registry.find((p) => p.name === name) ?? null;
}

export function listProviders(): VerifierProvider[] {
  return registry;
}
