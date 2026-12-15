import { IdentityError } from "./errors.js";

export interface ClaimRequest {
  address: string;
  publicKey: string;
  username: string;
  signature: [string, string];
}

export interface IdentityClient {
  claimUsername(req: ClaimRequest): Promise<void>;
  addressOf(username: string): Promise<string | null>;
}

/** Talks to services/account-service. */
export class HttpIdentityClient implements IdentityClient {
  constructor(
    private readonly baseUrl: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async claimUsername(req: ClaimRequest): Promise<void> {
    const res = await this.fetchImpl(`${this.baseUrl}/v1/usernames`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(req),
    });
    if (res.ok) return;
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new IdentityError(body.error ?? `claim failed (${res.status})`, res.status);
  }

  async addressOf(username: string): Promise<string | null> {
    const res = await this.fetchImpl(`${this.baseUrl}/v1/usernames/${encodeURIComponent(username)}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new IdentityError(`lookup failed (${res.status})`, res.status);
    return ((await res.json()) as { address: string }).address;
  }
}
