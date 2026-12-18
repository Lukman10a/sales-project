import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Logger, UnauthorizedException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { Subscription } from '../entities/subscription.entity';
import type { Invoice } from '../entities/invoice.entity';
import type { BillingEvent } from '../entities/billing-event.entity';
import { JobRegistry } from '../jobs/job-registry';
import { InlineJobQueue } from '../jobs/job-queue';
import { RecordingMailer } from '../mail/mailer';
import {
  addMonth,
  BillingEventsService,
  businessIdOf,
} from './billing-events.service';
import type { BillingAccess } from './billing-access';
import type { BillingRepository } from './billing.repository';
import { PlanCatalog } from './plans';

const SECRET = 'sk_test_unit';
const BUSINESS = '11111111-1111-4111-8111-111111111111';
const FIXTURES = join(__dirname, '..', '..', 'test', 'fixtures', 'paystack');

/** A fixture with its placeholders filled, as raw bytes and a signature. */
function delivery(name: string, vars: Record<string, string> = {}) {
  const values: Record<string, string> = {
    businessId: BUSINESS,
    email: 'ada@shop.ng',
    customer: 'CUS_unit',
    subscription: 'SUB_unit',
    reference: 'ref_unit',
    invoice: 'INV_unit',
    id: '4099260516',
    ...vars,
  };
  const text = readFileSync(join(FIXTURES, `${name}.json`), 'utf8').replace(
    /\{\{(\w+)\}\}/g,
    (_m, k: string) => values[k],
  );
  const raw = Buffer.from(text);
  return {
    raw,
    body: JSON.parse(text) as unknown,
    signature: createHmac('sha512', SECRET).update(raw).digest('hex'),
  };
}

/** Subscriptions, invoices and events in memory, behaving like the table. */
class FakeRepo {
  subs = new Map<string, Subscription>();
  invoices = new Map<string, Invoice>();
  events = new Map<string, BillingEvent>();

  constructor(sub?: Partial<Subscription>) {
    this.subs.set(BUSINESS, {
      id: 's1',
      businessId: BUSINESS,
      plan: 'trial',
      status: 'trialing',
      trialEndsAt: new Date('2026-11-30T10:00:00Z'),
      currentPeriodEnd: null,
      graceEndsAt: null,
      cancelAtPeriodEnd: false,
      paystackCustomerCode: null,
      paystackSubscriptionCode: null,
      paystackEmailToken: null,
      noticesSent: [],
      createdAt: new Date(),
      updatedAt: new Date(),
      ...sub,
    });
  }

  sub() {
    return this.subs.get(BUSINESS)!;
  }
  transaction<T>(fn: () => Promise<T>) {
    return fn();
  }
  lockForBusiness(b: string) {
    const s = this.subs.get(b);
    return Promise.resolve(s ? { ...s } : null);
  }
  findForBusiness(b: string) {
    return this.lockForBusiness(b);
  }
  saveSubscription(b: string, s: Subscription) {
    this.subs.set(b, { ...s });
    return Promise.resolve(s);
  }
  findByCustomerCode(code: string) {
    return Promise.resolve(
      [...this.subs.values()].find((s) => s.paystackCustomerCode === code) ??
        null,
    );
  }
  findBySubscriptionCode(code: string) {
    return Promise.resolve(
      [...this.subs.values()].find(
        (s) => s.paystackSubscriptionCode === code,
      ) ?? null,
    );
  }
  findChangeable() {
    return Promise.resolve([...this.subs.values()]);
  }
  findInvoice(reference: string) {
    return Promise.resolve(this.invoices.get(reference) ?? null);
  }
  saveInvoice(b: string, i: Partial<Invoice>) {
    const row = { ...i, businessId: b, id: i.id ?? randomUUID() } as Invoice;
    this.invoices.set(row.reference, row);
    return Promise.resolve(row);
  }
  ownerContact() {
    return Promise.resolve({ email: 'ada@shop.ng', firstName: 'Ada' });
  }
  recordEvent(row: Pick<BillingEvent, 'eventKey' | 'event' | 'payload'>) {
    if ([...this.events.values()].some((e) => e.eventKey === row.eventKey)) {
      return Promise.resolve(null);
    }
    const id = randomUUID();
    this.events.set(id, {
      ...row,
      id,
      businessId: null,
      receivedAt: new Date(),
      processedAt: null,
    });
    return Promise.resolve(id);
  }
  findEvent(id: string) {
    return Promise.resolve(this.events.get(id) ?? null);
  }
  markProcessed(id: string) {
    this.events.get(id)!.processedAt = new Date();
    return Promise.resolve();
  }
}

describe('BillingEventsService', () => {
  let repo: FakeRepo;
  let mailer: RecordingMailer;
  let audit: { record: jest.Mock };
  let access: { invalidate: jest.Mock };
  let paystack: { disableSubscription: jest.Mock };
  let queue: InlineJobQueue;
  let service: BillingEventsService;
  let clock: Date;

  const catalog = new PlanCatalog({
    PLAN_STANDARD_KOBO: 600_000,
    PLAN_BUSINESS_KOBO: 1_200_000,
    PAYSTACK_PLAN_STANDARD: 'PLN_std_test',
    PAYSTACK_PLAN_BUSINESS: 'PLN_biz_test',
  });

  function setup(sub?: Partial<Subscription>) {
    repo = new FakeRepo(sub);
    mailer = new RecordingMailer();
    audit = { record: jest.fn().mockResolvedValue(undefined) };
    access = { invalidate: jest.fn().mockResolvedValue(undefined) };
    paystack = { disableSubscription: jest.fn().mockResolvedValue(undefined) };
    const registry = new JobRegistry();
    queue = new InlineJobQueue(registry, 0, 1);
    clock = new Date('2026-11-23T10:00:00Z');
    service = new BillingEventsService(
      repo as unknown as BillingRepository,
      access as unknown as BillingAccess,
      catalog,
      audit as unknown as AuditService,
      registry,
      queue,
      mailer,
      paystack as never,
      { frontendUrl: 'https://app.luxa.app', paystackSecret: SECRET },
      () => clock,
    );
    service.onModuleInit();
  }

  async function send(name: string, vars?: Record<string, string>) {
    const d = delivery(name, vars);
    await service.receive(d.raw, d.signature, d.body);
    await queue.drain();
  }

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    setup();
  });
  afterEach(() => jest.restoreAllMocks());

  it('rejects a forged webhook and stores nothing', async () => {
    const d = delivery('charge-success');
    const forged = createHmac('sha512', 'not-the-secret')
      .update(d.raw)
      .digest('hex');
    await expect(service.receive(d.raw, forged, d.body)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(
      service.receive(Buffer.from(`${d.raw.toString()} `), d.signature, d.body),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(repo.events.size).toBe(0);
    expect(repo.sub().status).toBe('trialing');
  });

  it('activates the plan on charge.success, with an invoice and a receipt', async () => {
    await send('charge-success');

    expect(repo.sub()).toMatchObject({
      plan: 'standard',
      status: 'active',
      paystackCustomerCode: 'CUS_unit',
      currentPeriodEnd: new Date('2026-12-23T10:05:00.000Z'),
    });
    expect(repo.invoices.get('ref_unit')).toMatchObject({
      amount: 6000,
      status: 'paid',
      plan: 'standard',
    });
    expect(mailer.sent.map((m) => m.kind)).toEqual(['payment-receipt']);
    expect(access.invalidate).toHaveBeenCalledWith(BUSINESS);
    const stored = [...repo.events.values()][0];
    expect(stored.payload).not.toHaveProperty('authorization');
    expect(stored.processedAt).not.toBeNull();
  });

  it('treats a replayed webhook as a no-op', async () => {
    await send('charge-success');
    audit.record.mockClear();
    mailer.clear();

    await send('charge-success');
    expect(repo.events.size).toBe(1);
    expect(repo.invoices.size).toBe(1);
    expect(audit.record).not.toHaveBeenCalled();
    expect(mailer.sent).toHaveLength(0);
  });

  it('runs a job twice without applying it twice', async () => {
    const d = delivery('charge-success');
    await service.receive(d.raw, d.signature, d.body);
    await queue.drain();
    const [id] = [...repo.events.keys()];
    repo.events.get(id)!.processedAt = null;
    audit.record.mockClear();

    await service.apply(id);
    expect(repo.invoices.size).toBe(1);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('links the subscription by customer, and stops an old one on a plan change', async () => {
    await send('charge-success');
    await send('subscription-create');
    expect(repo.sub()).toMatchObject({
      paystackSubscriptionCode: 'SUB_unit',
      paystackEmailToken: 'd7gofp6yppn3qz7',
    });
    expect(paystack.disableSubscription).not.toHaveBeenCalled();

    await send('subscription-create', { subscription: 'SUB_new' });
    expect(repo.sub().paystackSubscriptionCode).toBe('SUB_new');
    expect(paystack.disableSubscription).toHaveBeenCalledWith(
      'SUB_unit',
      'd7gofp6yppn3qz7',
    );
  });

  it('starts a 7-day grace period on a failed renewal, once', async () => {
    await send('charge-success');
    await send('subscription-create');
    mailer.clear();
    clock = new Date('2026-12-23T00:10:00Z');

    await send('invoice-payment-failed', { reference: 'ref_fail' });
    expect(repo.sub()).toMatchObject({
      status: 'past_due',
      graceEndsAt: new Date('2026-12-30T00:10:00Z'),
    });
    expect(repo.invoices.get('ref_fail')?.status).toBe('failed');
    expect(mailer.sent.map((m) => m.kind)).toEqual(['payment-failed']);

    clock = new Date('2026-12-24T00:10:00Z');
    await send('invoice-payment-failed', {
      reference: 'ref_fail2',
      invoice: 'INV_2',
    });
    expect(repo.sub().graceEndsAt).toEqual(new Date('2026-12-30T00:10:00Z'));
  });

  it('marks a subscription not renewing, then cancelled', async () => {
    await send('charge-success');
    await send('subscription-create');

    await send('subscription-not-renew');
    expect(repo.sub()).toMatchObject({
      status: 'active',
      cancelAtPeriodEnd: true,
    });
    await send('subscription-disable');
    expect(repo.sub().status).toBe('cancelled');
  });

  it('ignores the end of a subscription that was already replaced', async () => {
    setup({ paystackSubscriptionCode: 'SUB_current', status: 'active' });
    repo.sub().paystackCustomerCode = 'CUS_unit';
    await send('subscription-disable', { subscription: 'SUB_old' });
    expect(repo.sub().status).toBe('active');
  });

  it('retries an event that arrives before its business is linked', async () => {
    const d = delivery('subscription-create', { customer: 'CUS_unknown' });
    await service.receive(d.raw, d.signature, d.body);
    await queue.drain();
    const [event] = [...repo.events.values()];
    expect(event.processedAt).toBeNull();
  });

  describe('sweep', () => {
    it('stores an expired trial as read-only and audits it', async () => {
      setup({ trialEndsAt: new Date('2026-11-23T09:00:00Z') });
      await expect(service.sweep()).resolves.toEqual({
        changed: 1,
        reminded: 0,
      });
      expect(repo.sub().status).toBe('read_only');
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'billing.subscription_changed' }),
      );
    });

    it('sends the 3-day then the 1-day trial reminder, each once', async () => {
      setup({ trialEndsAt: new Date('2026-11-26T08:00:00Z') });
      await service.sweep();
      await service.sweep();
      expect(mailer.sent.map((m) => m.subject)).toEqual([
        'Your LUXA trial ends in 3 days',
      ]);

      clock = new Date('2026-11-25T10:00:00Z');
      await service.sweep();
      await service.sweep();
      expect(mailer.sent.map((m) => m.subject)).toEqual([
        'Your LUXA trial ends in 3 days',
        'Your LUXA trial ends tomorrow',
      ]);
    });

    it('reminds a past-due business two days before read-only', async () => {
      setup({
        plan: 'standard',
        status: 'past_due',
        graceEndsAt: new Date('2026-11-25T08:00:00Z'),
      });
      await service.sweep();
      await service.sweep();
      expect(mailer.sent).toHaveLength(1);
      expect(mailer.sent[0].text).toContain('read-only in 2 days');
    });
  });
});

describe('billing event helpers', () => {
  it('reads the business id from metadata, object or string', () => {
    expect(businessIdOf({ metadata: { businessId: BUSINESS } })).toBe(BUSINESS);
    expect(
      businessIdOf({ metadata: JSON.stringify({ businessId: BUSINESS }) }),
    ).toBe(BUSINESS);
    expect(businessIdOf({ metadata: { businessId: 'drop table' } })).toBeNull();
    expect(businessIdOf({})).toBeNull();
  });

  it('adds a calendar month in UTC', () => {
    expect(addMonth(new Date('2026-11-23T10:05:00Z'))).toEqual(
      new Date('2026-12-23T10:05:00Z'),
    );
  });
});
