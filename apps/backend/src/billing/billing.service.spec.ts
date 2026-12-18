import {
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { BillingAccess, AccessState } from './billing-access';
import type { BillingRepository } from './billing.repository';
import { BillingService } from './billing.service';
import { PlanCatalog } from './plans';
import { PaystackError, type PaystackClient } from './paystack';

const now = new Date('2026-11-23T10:00:00Z');
const catalog = new PlanCatalog({
  PLAN_STANDARD_KOBO: 600_000,
  PLAN_BUSINESS_KOBO: 1_200_000,
  PAYSTACK_PLAN_STANDARD: 'PLN_std',
  PAYSTACK_PLAN_BUSINESS: 'PLN_biz',
});

const state = (over: Partial<AccessState> = {}): AccessState => ({
  plan: 'trial',
  status: 'trialing',
  level: 'full',
  features: ['ai_assistant', 'label_printing'],
  staffSeats: null,
  trialEndsAt: new Date('2026-11-26T10:00:00Z'),
  currentPeriodEnd: null,
  graceEndsAt: null,
  cancelAtPeriodEnd: false,
  ...over,
});

describe('BillingService', () => {
  let repo: Record<string, jest.Mock>;
  let access: { for: jest.Mock };
  let audit: { record: jest.Mock };
  let paystack: { initialize: jest.Mock };
  const actor = { id: 'u1', name: 'Ada', businessId: 'b1' };

  const make = (client: unknown = paystack) =>
    new BillingService(
      repo as unknown as BillingRepository,
      access as unknown as BillingAccess,
      catalog,
      audit as unknown as AuditService,
      client as PaystackClient | null,
      { frontendUrl: 'https://app.luxa.app' },
      () => now,
    );

  beforeEach(() => {
    repo = {
      startTrial: jest.fn().mockResolvedValue({}),
      countSeats: jest.fn().mockResolvedValue(2),
      recentInvoices: jest.fn().mockResolvedValue([]),
      ownerContact: jest
        .fn()
        .mockResolvedValue({ email: 'ada@shop.ng', firstName: 'Ada' }),
    };
    access = { for: jest.fn().mockResolvedValue(state()) };
    audit = { record: jest.fn().mockResolvedValue(undefined) };
    paystack = {
      initialize: jest.fn().mockResolvedValue({
        authorizationUrl: 'https://checkout.paystack.com/x',
        reference: 'ref1',
      }),
    };
  });

  it('starts a 14-day trial', async () => {
    await make().startTrial('b1');
    expect(repo.startTrial).toHaveBeenCalledWith(
      'b1',
      new Date('2026-12-07T10:00:00Z'),
    );
  });

  it('describes the plan, seats and offers', async () => {
    const overview = await make().overview('b1');
    expect(overview).toMatchObject({
      plan: 'trial',
      status: 'trialing',
      access: 'full',
      trialDaysLeft: 3,
      renewsOn: null,
      seats: { used: 2, limit: null },
      billingConfigured: true,
    });
    expect(overview.plans.map((p) => p.amount)).toEqual([6000, 12000]);
  });

  it('starts checkout with the owner email and the plan code', async () => {
    await expect(make().checkout(actor, 'business')).resolves.toEqual({
      authorizationUrl: 'https://checkout.paystack.com/x',
      reference: 'ref1',
    });
    expect(paystack.initialize).toHaveBeenCalledWith({
      email: 'ada@shop.ng',
      amountKobo: 1_200_000,
      planCode: 'PLN_biz',
      callbackUrl: 'https://app.luxa.app/settings?billing=return',
      metadata: { businessId: 'b1', plan: 'business' },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'billing.checkout_started' }),
    );
  });

  it('refuses checkout when unconfigured, already on the plan, or Paystack fails', async () => {
    await expect(make(null).checkout(actor, 'standard')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );

    access.for.mockResolvedValue(state({ plan: 'standard', status: 'active' }));
    await expect(make().checkout(actor, 'standard')).rejects.toBeInstanceOf(
      ConflictException,
    );

    access.for.mockResolvedValue(state());
    paystack.initialize.mockRejectedValue(new PaystackError(500, 'checkout'));
    await expect(make().checkout(actor, 'standard')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('allows staff up to the plan seat limit', async () => {
    access.for.mockResolvedValue(state({ plan: 'standard', staffSeats: 5 }));
    repo.countSeats.mockResolvedValue(4);
    await expect(make().assertSeatAvailable('b1')).resolves.toBeUndefined();

    repo.countSeats.mockResolvedValue(5);
    const err = await make()
      .assertSeatAvailable('b1')
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ForbiddenException);
    expect((err as ForbiddenException).getResponse()).toMatchObject({
      code: 'seat_limit',
      limit: 5,
    });
  });

  it('never counts seats on an unlimited plan', async () => {
    await make().assertSeatAvailable('b1');
    expect(repo.countSeats).not.toHaveBeenCalled();
  });
});
