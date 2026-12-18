import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const PAYSTACK_API = 'https://api.paystack.co';

/** A Paystack API failure. Carries the status only, never the body. */
export class PaystackError extends Error {
  constructor(
    readonly status: number | null,
    what: string,
  ) {
    super(
      status === null
        ? `Paystack unreachable during ${what}`
        : `Paystack responded ${status} to ${what}`,
    );
  }
}

/**
 * Paystack signs each webhook with HMAC-SHA512 of the raw body, keyed by the
 * secret key, hex encoded in `x-paystack-signature`.
 */
export function verifySignature(
  rawBody: Buffer | undefined,
  signature: string | undefined,
  secret: string | undefined,
): boolean {
  if (!rawBody || !signature || !secret) return false;
  if (!/^[0-9a-f]+$/i.test(signature)) return false;
  const expected = createHmac('sha512', secret).update(rawBody).digest();
  const given = Buffer.from(signature, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export interface PaystackEvent {
  event: string;
  data: Record<string, unknown>;
}

/** Reads `{event, data}` from a parsed body, or null if it is not one. */
export function asEvent(body: unknown): PaystackEvent | null {
  if (!body || typeof body !== 'object') return null;
  const { event, data } = body as Record<string, unknown>;
  if (typeof event !== 'string' || !event || event.length > 100) return null;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  return { event, data: data as Record<string, unknown> };
}

/** A non-empty string (numbers become strings), else undefined. */
export const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v
    ? v
    : typeof v === 'number' && Number.isFinite(v)
      ? String(v)
      : undefined;

/**
 * What makes a delivery unique. Paystack sends no event id, so this is the
 * event name plus the record's own id (or code, or reference); failing those,
 * a hash of the whole body. A retried delivery has the same key.
 */
export function eventKey(e: PaystackEvent, rawBody: Buffer): string {
  const d = e.data;
  const id =
    str(d.id) ??
    str(d.invoice_code) ??
    str(d.reference) ??
    str(d.subscription_code);
  const key = id ?? createHash('sha256').update(rawBody).digest('hex');
  return `${e.event}:${key}`.slice(0, 255);
}

/** The event data without card details, as stored. */
export function withoutCard(
  data: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(data).filter(([k]) => k !== 'authorization'),
  );
}

export interface InitializeInput {
  email: string;
  amountKobo: number;
  planCode: string;
  callbackUrl: string;
  metadata: Record<string, string>;
}

/** The few Paystack API calls billing makes. */
export class PaystackClient {
  constructor(
    private readonly secretKey: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  /** Starts a checkout; the customer pays on the Paystack page. */
  async initialize(
    input: InitializeInput,
  ): Promise<{ authorizationUrl: string; reference: string }> {
    const body = await this.call('/transaction/initialize', 'checkout', {
      email: input.email,
      amount: String(input.amountKobo),
      plan: input.planCode,
      callback_url: input.callbackUrl,
      metadata: JSON.stringify(input.metadata),
    });
    const data = body.data as Record<string, unknown> | undefined;
    const authorizationUrl = str(data?.authorization_url);
    const reference = str(data?.reference);
    if (!authorizationUrl || !reference) {
      throw new PaystackError(200, 'checkout without an authorization url');
    }
    return { authorizationUrl, reference };
  }

  /** Stops a subscription renewing (used when a business changes plan). */
  async disableSubscription(code: string, token: string): Promise<void> {
    await this.call('/subscription/disable', 'disable subscription', {
      code,
      token,
    });
  }

  private async call(
    path: string,
    what: string,
    payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    let res: Response;
    try {
      res = await this.fetchFn(`${PAYSTACK_API}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new PaystackError(null, what);
    }
    if (!res.ok) throw new PaystackError(res.status, what);
    try {
      return (await res.json()) as Record<string, unknown>;
    } catch {
      throw new PaystackError(res.status, `${what} (unreadable body)`);
    }
  }
}
