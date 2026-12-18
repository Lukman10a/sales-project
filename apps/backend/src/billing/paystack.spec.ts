import { createHmac } from 'node:crypto';
import {
  asEvent,
  eventKey,
  PaystackClient,
  PaystackError,
  verifySignature,
  withoutCard,
} from './paystack';

const secret = 'sk_test_secret';
const body = Buffer.from('{"event":"charge.success","data":{"id":1}}');
const sign = (b: Buffer, key = secret) =>
  createHmac('sha512', key).update(b).digest('hex');

describe('verifySignature', () => {
  it('accepts the HMAC-SHA512 of the raw body', () => {
    expect(verifySignature(body, sign(body), secret)).toBe(true);
  });

  it('rejects a wrong key, a changed body, or a missing signature', () => {
    expect(verifySignature(body, sign(body, 'other'), secret)).toBe(false);
    expect(
      verifySignature(Buffer.from(`${body.toString()} `), sign(body), secret),
    ).toBe(false);
    expect(verifySignature(body, undefined, secret)).toBe(false);
    expect(verifySignature(undefined, sign(body), secret)).toBe(false);
    expect(verifySignature(body, sign(body), undefined)).toBe(false);
  });

  it('rejects signatures of the wrong length or not hex', () => {
    expect(verifySignature(body, sign(body).slice(0, 64), secret)).toBe(false);
    expect(verifySignature(body, 'zz'.repeat(64), secret)).toBe(false);
  });
});

describe('events', () => {
  it('reads only well-formed events', () => {
    expect(asEvent({ event: 'charge.success', data: { id: 1 } })).toEqual({
      event: 'charge.success',
      data: { id: 1 },
    });
    expect(asEvent({ event: 'x' })).toBeNull();
    expect(asEvent({ event: 'x', data: [] })).toBeNull();
    expect(asEvent('nope')).toBeNull();
  });

  it('keys an event by name and id, code or reference, else by hash', () => {
    const raw = Buffer.from('{}');
    expect(eventKey({ event: 'charge.success', data: { id: 42 } }, raw)).toBe(
      'charge.success:42',
    );
    expect(
      eventKey(
        { event: 'subscription.disable', data: { subscription_code: 'SUB_1' } },
        raw,
      ),
    ).toBe('subscription.disable:SUB_1');
    const hashed = eventKey({ event: 'odd', data: {} }, raw);
    expect(hashed).toMatch(/^odd:[0-9a-f]{64}$/);
    expect(eventKey({ event: 'odd', data: {} }, raw)).toBe(hashed);
  });

  it('drops card details before an event is stored', () => {
    expect(withoutCard({ id: 1, authorization: { last4: '4081' } })).toEqual({
      id: 1,
    });
  });
});

describe('PaystackClient', () => {
  const ok = (json: unknown) =>
    jest.fn().mockResolvedValue({ ok: true, status: 200, json: () => json });

  it('initialises a checkout for the plan', async () => {
    const fetchFn = ok({
      status: true,
      data: {
        authorization_url: 'https://checkout.paystack.com/x',
        reference: 'r1',
      },
    });
    const client = new PaystackClient('sk_test', fetchFn);

    await expect(
      client.initialize({
        email: 'ada@shop.ng',
        amountKobo: 600_000,
        planCode: 'PLN_std',
        callbackUrl: 'https://app.luxa.app/settings',
        metadata: { businessId: 'b1', plan: 'standard' },
      }),
    ).resolves.toEqual({
      authorizationUrl: 'https://checkout.paystack.com/x',
      reference: 'r1',
    });
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.paystack.co/transaction/initialize');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer sk_test' });
    expect(JSON.parse(init.body as string)).toMatchObject({
      plan: 'PLN_std',
      amount: '600000',
      metadata: JSON.stringify({ businessId: 'b1', plan: 'standard' }),
    });
  });

  it('reports only the status when Paystack refuses or is unreachable', async () => {
    const refused = new PaystackClient(
      'sk',
      jest.fn().mockResolvedValue({ ok: false, status: 400 }),
    );
    const down = new PaystackClient(
      'sk',
      jest.fn().mockRejectedValue(new Error('ECONNRESET ada@shop.ng')),
    );
    const errors = await Promise.all([
      refused.disableSubscription('SUB', 'tok').catch((e: unknown) => e),
      down.disableSubscription('SUB', 'tok').catch((e: unknown) => e),
    ]);
    expect(errors[0]).toBeInstanceOf(PaystackError);
    expect((errors[0] as PaystackError).status).toBe(400);
    expect((errors[1] as Error).message).not.toContain('ada@');
  });
});
