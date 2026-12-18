import type { Plan, SubscriptionStatus } from '../entities/subscription.entity';

/** Full: everything the plan allows. Read-only: sign in, look, export. */
export type AccessLevel = 'full' | 'read_only';

/** The parts of a subscription that decide access. */
export interface SubscriptionSnapshot {
  plan: Plan;
  status: SubscriptionStatus;
  trialEndsAt: Date;
  currentPeriodEnd: Date | null;
  graceEndsAt: Date | null;
  cancelAtPeriodEnd: boolean;
}

/**
 * A renewal charge can land a little after the period ends; access holds
 * for this long before an unrenewed subscription counts as lapsed.
 */
export const RENEWAL_SLACK_MS = 2 * 24 * 60 * 60 * 1000;

const passed = (at: Date | null, now: Date, slackMs = 0) =>
  at !== null && now.getTime() >= at.getTime() + slackMs;

/**
 * The status a subscription has now, worked out from its dates, so an
 * expired trial or grace period takes effect the moment it ends rather than
 * when the nightly sweep stores it.
 */
export function effectiveStatus(
  sub: SubscriptionSnapshot,
  now: Date,
): SubscriptionStatus {
  switch (sub.status) {
    case 'trialing':
      return passed(sub.trialEndsAt, now) ? 'read_only' : 'trialing';
    case 'past_due':
      return sub.graceEndsAt === null || passed(sub.graceEndsAt, now)
        ? 'read_only'
        : 'past_due';
    case 'active':
      if (!passed(sub.currentPeriodEnd, now, RENEWAL_SLACK_MS)) return 'active';
      return sub.cancelAtPeriodEnd ? 'cancelled' : 'read_only';
    default:
      return sub.status;
  }
}

/** Whether the business may record new work. */
export function accessLevel(sub: SubscriptionSnapshot, now: Date): AccessLevel {
  const status = effectiveStatus(sub, now);
  if (status === 'trialing' || status === 'active' || status === 'past_due') {
    return 'full';
  }
  // A cancelled plan keeps working until the end of what was paid for.
  if (
    status === 'cancelled' &&
    sub.currentPeriodEnd !== null &&
    !passed(sub.currentPeriodEnd, now)
  ) {
    return 'full';
  }
  return 'read_only';
}

/** Whole days until `at`, rounded up; 0 once it has passed. */
export function daysUntil(at: Date | null, now: Date): number | null {
  if (!at) return null;
  const ms = at.getTime() - now.getTime();
  return ms <= 0 ? 0 : Math.ceil(ms / 86_400_000);
}
