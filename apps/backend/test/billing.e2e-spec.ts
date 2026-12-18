import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import type { Mailer, MailMessage } from '../src/mail/mailer';

// Paystack subscriptions and plan limits (T40) against a real database,
// driven by recorded webhook fixtures signed with a test secret.
const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'Correct-Horse-42';
const SECRET = 'sk_test_e2e_billing';
const FIXTURES = join(__dirname, 'fixtures', 'paystack');
type Jar = Record<string, string>;

function cookiesOf(res: request.Response, into: Jar = {}): Jar {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  for (const line of raw ?? []) {
    const [pair] = line.split(';');
    const eq = pair.indexOf('=');
    const value = pair.slice(eq + 1);
    if (value) into[pair.slice(0, eq)] = value;
    else delete into[pair.slice(0, eq)];
  }
  return into;
}

const cookieHeader = (jar: Jar) =>
  Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');

class CollectingMailer implements Mailer {
  sent: MailMessage[] = [];
  send(message: MailMessage) {
    this.sent.push(message);
    return Promise.resolve();
  }
}

/** A fixture with its placeholders filled, and its Paystack signature. */
function fixture(name: string, vars: Record<string, string>) {
  const text = readFileSync(join(FIXTURES, `${name}.json`), 'utf8').replace(
    /\{\{(\w+)\}\}/g,
    (_m, k: string) => vars[k] ?? `missing-${k}`,
  );
  return {
    text,
    signature: createHmac('sha512', SECRET).update(text).digest('hex'),
  };
}

suite('Billing (e2e, real Postgres)', () => {
  jest.setTimeout(60_000);
  let app: INestApplication<App>;
  let db: DataSource;
  let drain: () => Promise<void>;
  let invalidate: (businessId: string) => Promise<void>;
  const mailer = new CollectingMailer();
  let seq = 0;
  let ipSeq = 0;
  const email = () => `billing-${Date.now()}-${seq++}@e2e.luxa.test`;
  const ip = () => `10.9.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.DB_MANUAL_INIT = 'false';
    process.env.PAYSTACK_SECRET_KEY = SECRET;
    process.env.PAYSTACK_PLAN_STANDARD = 'PLN_std_test';
    process.env.PAYSTACK_PLAN_BUSINESS = 'PLN_biz_test';
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { AppModule } =
      require('../src/app.module') as typeof import('../src/app.module');
    const { configureApp } =
      require('../src/bootstrap') as typeof import('../src/bootstrap');
    const { MAILER } =
      require('../src/mail/mailer') as typeof import('../src/mail/mailer');
    const { JOB_QUEUE } =
      require('../src/jobs/job-queue') as typeof import('../src/jobs/job-queue');
    const { BillingAccess } =
      require('../src/billing/billing-access') as typeof import('../src/billing/billing-access');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MAILER)
      .useValue(mailer)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    db = app.get(DataSource);
    await db.runMigrations();
    const queue = app.get<{ drain?: () => Promise<void> }>(JOB_QUEUE);
    drain = () => queue.drain?.() ?? Promise.resolve();
    const access = app.get(BillingAccess);
    invalidate = (b) => access.invalidate(b);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  const http = () => request(app.getHttpServer());
  const call = (method: string, path: string, jar: Jar) => {
    const verb = method.toLowerCase() as 'get' | 'post' | 'patch' | 'delete';
    const req = http()
      [verb](path)
      .set('Origin', ORIGIN)
      .set('X-Forwarded-For', ip())
      .set('Cookie', cookieHeader(jar));
    return jar.luxa_csrf ? req.set('x-csrf-token', jar.luxa_csrf) : req;
  };

  async function owner() {
    const address = email();
    const res = await call('POST', '/auth/register', {})
      .send({
        email: address,
        password: PASSWORD,
        firstName: 'Ada',
        lastName: 'Obi',
        businessName: 'Billing Shop',
      })
      .expect(201);
    const body = res.body as { user: { id: string } };
    return { jar: cookiesOf(res), id: body.user.id, email: address };
  }

  const varsFor = (o: { id: string; email: string }) => ({
    businessId: o.id,
    email: o.email,
    customer: `CUS_${o.id.slice(0, 8)}`,
    subscription: `SUB_${o.id.slice(0, 8)}`,
    reference: `ref_${o.id.slice(0, 8)}`,
    invoice: `INV_${o.id.slice(0, 8)}`,
    id: String(Date.now()) + String(seq++),
  });

  async function deliver(
    name: string,
    vars: Record<string, string>,
    signature?: string,
  ) {
    const f = fixture(name, vars);
    const res = await http()
      .post('/billing/paystack/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Forwarded-For', ip())
      .set('x-paystack-signature', signature ?? f.signature)
      .send(f.text);
    await drain();
    return res;
  }

  const subscription = (businessId: string) =>
    db
      .query<Array<{ status: string; plan: string; graceEndsAt: Date | null }>>(
        `SELECT * FROM "subscriptions" WHERE "businessId" = $1`,
        [businessId],
      )
      .then((r) => r[0]);

  const count = async (sql: string, params: unknown[]) =>
    Number((await db.query<Array<{ n: string }>>(sql, params))[0].n);

  async function product(jar: Jar) {
    const res = await call('POST', '/inventory', jar)
      .send({ name: `Rice ${seq++}`, sellingPrice: 100, quantity: 50 })
      .expect(201);
    return (res.body as { id: string }).id;
  }

  const sell = (jar: Jar, productId: string) =>
    call('POST', '/sales', jar)
      .set('Idempotency-Key', randomUUID())
      .send({ items: [{ productId, quantity: 1 }] });

  it('starts every new business on the 14-day trial', async () => {
    const a = await owner();
    const res = await call('GET', '/billing', a.jar).expect(200);
    expect(res.body).toMatchObject({
      plan: 'trial',
      status: 'trialing',
      access: 'full',
      trialDaysLeft: 14,
      seats: { used: 0, limit: null },
      plans: [
        expect.objectContaining({ plan: 'standard', amount: 6000 }),
        expect.objectContaining({ plan: 'business', amount: 12000 }),
      ],
    });
  });

  it('rejects a forged webhook and changes nothing', async () => {
    const a = await owner();
    const vars = varsFor(a);
    const forged = createHmac('sha512', 'not-the-secret')
      .update(fixture('charge-success', vars).text)
      .digest('hex');

    await deliver('charge-success', vars, forged).then((r) =>
      expect(r.status).toBe(401),
    );
    await deliver('charge-success', vars, '').then((r) =>
      expect(r.status).toBe(401),
    );

    expect((await subscription(a.id)).status).toBe('trialing');
    expect(
      await count(
        `SELECT COUNT(*)::text AS n FROM "billing_events" WHERE "businessId" = $1`,
        [a.id],
      ),
    ).toBe(0);
  });

  it('activates on charge.success, and a replay is a no-op', async () => {
    const a = await owner();
    const vars = varsFor(a);
    mailer.sent = [];

    expect((await deliver('charge-success', vars)).status).toBe(200);
    expect((await deliver('charge-success', vars)).status).toBe(200);

    expect(await subscription(a.id)).toMatchObject({
      plan: 'standard',
      status: 'active',
    });
    expect(
      await count(
        `SELECT COUNT(*)::text AS n FROM "invoices" WHERE "businessId" = $1`,
        [a.id],
      ),
    ).toBe(1);
    expect(
      await count(
        `SELECT COUNT(*)::text AS n FROM "audit_events" WHERE "businessId" = $1 AND "action" = 'billing.payment_succeeded'`,
        [a.id],
      ),
    ).toBe(1);
    expect(
      mailer.sent.filter((m) => m.kind === 'payment-receipt'),
    ).toHaveLength(1);

    await invalidate(a.id);
    const overview = await call('GET', '/billing', a.jar).expect(200);
    expect(overview.body).toMatchObject({
      status: 'active',
      seats: { limit: 5 },
      invoices: [expect.objectContaining({ amount: 6000, status: 'paid' })],
    });
  });

  it('goes past due on a failed renewal, then read-only after grace', async () => {
    const a = await owner();
    const vars = varsFor(a);
    await deliver('charge-success', vars);
    await deliver('subscription-create', vars);
    await deliver('invoice-payment-failed', {
      ...vars,
      reference: `${vars.reference}_fail`,
    });
    expect((await subscription(a.id)).status).toBe('past_due');

    await invalidate(a.id);
    const p = await product(a.jar);
    await sell(a.jar, p).expect(201);

    await db.query(
      `UPDATE "subscriptions" SET "graceEndsAt" = now() - interval '1 hour' WHERE "businessId" = $1`,
      [a.id],
    );
    await invalidate(a.id);
    const refused = await sell(a.jar, p).expect(402);
    expect(refused.body).toMatchObject({ code: 'subscription_read_only' });
  });

  it('lets a lapsed business sign in and export, but not record a sale', async () => {
    const a = await owner();
    const p = await product(a.jar);
    await sell(a.jar, p).expect(201);

    await db.query(
      `UPDATE "subscriptions" SET "trialEndsAt" = now() - interval '1 hour' WHERE "businessId" = $1`,
      [a.id],
    );
    await invalidate(a.id);

    await sell(a.jar, p).expect(402);
    await call('POST', '/inventory', a.jar)
      .send({ name: 'Beans', sellingPrice: 10, quantity: 1 })
      .expect(402);

    const signIn = await call('POST', '/auth/login', {}).send({
      email: a.email,
      password: PASSWORD,
    });
    expect(signIn.status).toBe(200);
    await call('GET', '/sales', a.jar).expect(200);
    await call('GET', '/dashboard/summary', a.jar).expect(200);
    // Generating a report is the export, so it stays open.
    await call('POST', '/reports', a.jar)
      .send({
        name: 'Last sales',
        type: 'sales',
        format: 'csv',
        dateRange: { start: '2026-01-01', end: '2026-12-31' },
      })
      .expect(201);
    const billing = await call('GET', '/billing', a.jar).expect(200);
    expect(billing.body).toMatchObject({
      status: 'read_only',
      access: 'read_only',
    });
  });

  it('holds Standard to five staff accounts', async () => {
    const a = await owner();
    await deliver('charge-success', varsFor(a));
    await invalidate(a.id);

    for (let i = 0; i < 5; i++) {
      await call('POST', '/staff/invites', a.jar)
        .send({ email: email(), name: `Staff ${i}`, role: 'cashier' })
        .expect(201);
    }
    const sixth = await call('POST', '/staff/invites', a.jar)
      .send({ email: email(), name: 'One Too Many', role: 'cashier' })
      .expect(403);
    expect(sixth.body).toMatchObject({ code: 'seat_limit', limit: 5 });
  });
});
