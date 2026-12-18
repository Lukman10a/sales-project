import {
  accessLevel,
  daysUntil,
  effectiveStatus,
  RENEWAL_SLACK_MS,
  type SubscriptionSnapshot,
} from './access';
import { PlanCatalog } from './plans';

const now = new Date('2026-11-23T10:00:00Z');
const at = (hours: number) => new Date(now.getTime() + hours * 3_600_000);

const sub = (over: Partial<SubscriptionSnapshot>): SubscriptionSnapshot => ({
  plan: 'trial',
  status: 'trialing',
  trialEndsAt: at(24),
  currentPeriodEnd: null,
  graceEndsAt: null,
  cancelAtPeriodEnd: false,
  ...over,
});

describe('billing access', () => {
  it.each([
    ['a trial that has not ended', sub({}), 'trialing', 'full'],
    [
      'a trial that has ended',
      sub({ trialEndsAt: at(-1) }),
      'read_only',
      'read_only',
    ],
    [
      'an active plan within its period',
      sub({ plan: 'standard', status: 'active', currentPeriodEnd: at(1) }),
      'active',
      'full',
    ],
    [
      'an active plan just past its period (renewal on its way)',
      sub({ plan: 'standard', status: 'active', currentPeriodEnd: at(-24) }),
      'active',
      'full',
    ],
    [
      'an active plan never renewed',
      sub({
        plan: 'standard',
        status: 'active',
        currentPeriodEnd: new Date(now.getTime() - RENEWAL_SLACK_MS - 1),
      }),
      'read_only',
      'read_only',
    ],
    [
      'a plan set not to renew, past its period',
      sub({
        plan: 'business',
        status: 'active',
        cancelAtPeriodEnd: true,
        currentPeriodEnd: at(-72),
      }),
      'cancelled',
      'read_only',
    ],
    [
      'a payment failure within the grace period',
      sub({ plan: 'standard', status: 'past_due', graceEndsAt: at(48) }),
      'past_due',
      'full',
    ],
    [
      'a payment failure past the grace period',
      sub({ plan: 'standard', status: 'past_due', graceEndsAt: at(-1) }),
      'read_only',
      'read_only',
    ],
    [
      'a cancelled plan still inside what was paid for',
      sub({ plan: 'standard', status: 'cancelled', currentPeriodEnd: at(5) }),
      'cancelled',
      'full',
    ],
    [
      'a cancelled plan after its period',
      sub({ plan: 'standard', status: 'cancelled', currentPeriodEnd: at(-5) }),
      'cancelled',
      'read_only',
    ],
    [
      'a stored read-only status',
      sub({ status: 'read_only' }),
      'read_only',
      'read_only',
    ],
  ] as const)('%s', (_name, s, status, level) => {
    expect(effectiveStatus(s, now)).toBe(status);
    expect(accessLevel(s, now)).toBe(level);
  });

  it('counts whole days left, rounding up', () => {
    expect(daysUntil(at(1), now)).toBe(1);
    expect(daysUntil(at(25), now)).toBe(2);
    expect(daysUntil(at(-1), now)).toBe(0);
    expect(daysUntil(null, now)).toBeNull();
  });
});

describe('PlanCatalog', () => {
  const catalog = new PlanCatalog({
    PLAN_STANDARD_KOBO: 600_000,
    PLAN_BUSINESS_KOBO: 1_200_000,
    PAYSTACK_PLAN_STANDARD: 'PLN_std',
    PAYSTACK_PLAN_BUSINESS: 'PLN_biz',
  });

  it('takes prices and plan codes from config', () => {
    expect(catalog.get('standard').amountKobo).toBe(600_000);
    expect(catalog.paystackCode('business')).toBe('PLN_biz');
    expect(catalog.offers()).toEqual([
      expect.objectContaining({
        plan: 'standard',
        amount: 6000,
        staffSeats: 5,
      }),
      expect.objectContaining({
        plan: 'business',
        amount: 12000,
        staffSeats: null,
      }),
    ]);
  });

  it('gives the trial and Business everything, Standard five staff', () => {
    expect(catalog.get('trial').features).toContain('ai_assistant');
    expect(catalog.get('business').features).toContain('label_printing');
    expect(catalog.get('standard').features).toEqual([]);
    expect(catalog.get('standard').staffSeats).toBe(5);
  });

  it('finds the plan by Paystack code, else by amount', () => {
    expect(catalog.planFor('PLN_biz')).toBe('business');
    expect(catalog.planFor('PLN_other', 600_000)).toBe('standard');
    expect(catalog.planFor(undefined, 123)).toBeUndefined();
  });
});
