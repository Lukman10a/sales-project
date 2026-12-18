import { ForbiddenException, HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import { of } from 'rxjs';
import type { SubscriptionSnapshot } from './access';
import {
  BillingAccess,
  MemorySnapshotStore,
  RedisSnapshotStore,
  type AccessState,
} from './billing-access';
import { PlanGuard } from './plan.guard';
import { SubscriptionAccessInterceptor } from './subscription-access.interceptor';
import { PlanCatalog } from './plans';
import type { BillingRepository } from './billing.repository';

const catalog = new PlanCatalog({
  PLAN_STANDARD_KOBO: 600_000,
  PLAN_BUSINESS_KOBO: 1_200_000,
});
const now = new Date('2026-11-23T10:00:00Z');
const later = (days: number) => new Date(now.getTime() + days * 86_400_000);

const snapshot = (over: Partial<SubscriptionSnapshot> = {}) => ({
  plan: 'trial' as const,
  status: 'trialing' as const,
  trialEndsAt: later(10),
  currentPeriodEnd: null,
  graceEndsAt: null,
  cancelAtPeriodEnd: false,
  ...over,
});

function contextFor(
  req: Record<string, unknown>,
  meta: Record<string, unknown> = {},
): { ctx: ExecutionContext; reflector: Reflector } {
  const handler = () => undefined;
  const reflector = new Reflector();
  jest
    .spyOn(reflector, 'getAllAndOverride')
    .mockImplementation((key: unknown) => meta[key as string]);
  const ctx = {
    getType: () => 'http',
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { ctx, reflector };
}

const accessWith = (state: Partial<AccessState>) =>
  ({
    for: jest.fn().mockResolvedValue({
      level: 'full',
      features: [],
      ...state,
    }),
  }) as unknown as BillingAccess;

describe('PlanGuard', () => {
  it('lets routes without @RequiresPlan through', async () => {
    const { ctx, reflector } = contextFor({ user: { businessId: 'b1' } });
    await expect(
      new PlanGuard(reflector, accessWith({})).canActivate(ctx),
    ).resolves.toBe(true);
  });

  it('allows a plan with the feature and refuses one without', async () => {
    const meta = { 'billing:requiresPlan': 'ai_assistant' };
    const { ctx, reflector } = contextFor({ user: { businessId: 'b1' } }, meta);

    await expect(
      new PlanGuard(
        reflector,
        accessWith({ features: ['ai_assistant'] }),
      ).canActivate(ctx),
    ).resolves.toBe(true);

    const refused = await new PlanGuard(reflector, accessWith({}))
      .canActivate(ctx)
      .catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(ForbiddenException);
    expect((refused as ForbiddenException).getResponse()).toMatchObject({
      code: 'plan_required',
      feature: 'ai_assistant',
    });
  });
});

describe('SubscriptionAccessInterceptor', () => {
  const next = { handle: () => of('ok') };
  const run = (
    req: Record<string, unknown>,
    level: 'full' | 'read_only',
    meta: Record<string, unknown> = {},
  ) => {
    const { ctx, reflector } = contextFor(req, meta);
    return new SubscriptionAccessInterceptor(
      reflector,
      accessWith({ level }),
    ).intercept(ctx, next);
  };
  const user = { businessId: 'b1' };

  it('refuses writes with 402 once the business is read-only', async () => {
    const err = await run({ method: 'POST', user }, 'read_only').catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(402);
    expect((err as HttpException).getResponse()).toMatchObject({
      code: 'subscription_read_only',
    });
  });

  it('always allows reads, signed-out requests and allow-listed routes', async () => {
    await expect(
      run({ method: 'GET', user }, 'read_only'),
    ).resolves.toBeDefined();
    await expect(run({ method: 'POST' }, 'read_only')).resolves.toBeDefined();
    await expect(
      run({ method: 'POST', user }, 'read_only', {
        'billing:allowReadOnly': true,
      }),
    ).resolves.toBeDefined();
  });

  it('allows writes with full access', async () => {
    await expect(run({ method: 'PATCH', user }, 'full')).resolves.toBeDefined();
  });
});

describe('BillingAccess', () => {
  const repo = () => ({
    findForBusiness: jest.fn().mockResolvedValue(null),
    startTrial: jest
      .fn()
      .mockImplementation((_b: string, trialEndsAt: Date) =>
        Promise.resolve({ ...snapshot({ trialEndsAt }), id: 's1' }),
      ),
  });

  it('starts a trial for a business that has none, then caches it', async () => {
    const r = repo();
    const access = new BillingAccess(
      r as unknown as BillingRepository,
      catalog,
      new MemorySnapshotStore(),
      () => now,
    );

    const state = await access.for('b1');
    expect(state).toMatchObject({
      status: 'trialing',
      level: 'full',
      staffSeats: null,
    });
    expect((r.startTrial.mock.calls[0] as [string, Date])[1]).toEqual(
      later(14),
    );
    await access.for('b1');
    expect(r.findForBusiness).toHaveBeenCalledTimes(1);

    await access.invalidate('b1');
    await access.for('b1');
    expect(r.findForBusiness).toHaveBeenCalledTimes(2);
  });

  it('works out the level from dates, even from a cached snapshot', async () => {
    const r = repo();
    r.findForBusiness.mockResolvedValue(
      snapshot({ plan: 'standard', status: 'past_due', graceEndsAt: later(1) }),
    );
    let clock = now;
    const access = new BillingAccess(
      r as unknown as BillingRepository,
      catalog,
      new MemorySnapshotStore(60_000_000),
      () => clock,
    );
    expect((await access.for('b1')).level).toBe('full');
    clock = later(2);
    expect(await access.for('b1')).toMatchObject({
      status: 'read_only',
      level: 'read_only',
      staffSeats: 5,
    });
  });

  it('keeps snapshots in Redis with their dates, failing soft', async () => {
    const data = new Map<string, string>();
    const redis = {
      get: jest.fn((k: string) => Promise.resolve(data.get(k) ?? null)),
      set: jest.fn((k: string, v: string) => {
        data.set(k, v);
        return Promise.resolve('OK');
      }),
      del: jest.fn((k: string) => Promise.resolve(Number(data.delete(k)))),
    };
    const store = new RedisSnapshotStore(redis as never);
    await store.set('b1', snapshot());
    expect([...data.keys()]).toEqual(['luxa:billing:b1']);
    const back = await store.get('b1');
    expect(back?.trialEndsAt).toEqual(later(10));
    expect(back?.currentPeriodEnd).toBeNull();

    redis.get.mockRejectedValueOnce(new Error('down'));
    await expect(store.get('b1')).resolves.toBeUndefined();
  });
});
